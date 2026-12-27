import { unstable_cache } from 'next/cache'
import { NextRequest, NextResponse } from 'next/server'
import { guardRequestOrGuest } from '@/lib/apiGuard'
import { parseCoords } from '@/lib/coords'
import type { TransitDeparture, TransitStation } from '@/lib/types'

// Swiss public transport data from transport.opendata.ch (free, no API key):
//  - /v1/locations?x={lat}&y={lng}&type=station → nearest stations with distance in meters
//  - /v1/stationboard?id={id}                   → real upcoming departures
//  - /v1/stationboard?…&datetime=…              → the timetable for a given morning
// Attribution: "Source: transport.opendata.ch / Swiss public transport".

const BASE = 'https://transport.opendata.ch/v1'
const TIMEOUT_MS = 10000

const STATION_RADIUS_M = 800 // stations within this distance count toward density
const BOARD_STATIONS = 4 // how many nearby stations get a live departure board
const BOARD_LIMIT = 6
const PEAK_LIMIT = 300 // more than any single station has between 08:00 and 09:00

interface RawStation {
  id?: string | null
  name?: string | null
  distance?: number | null
  icon?: string | null
  coordinate?: { x?: number | null; y?: number | null }
}

interface RawJourney {
  category?: string | null
  number?: string | null
  to?: string | null
  stop?: { departure?: string | null; delay?: number | null }
}

async function fetchJson(url: string): Promise<unknown | null> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    const res = await fetch(url, { signal: controller.signal, cache: 'no-store' })
    if (!res.ok) {
      console.log(`[transit-ch] fetch failed (${res.status}): ${url.slice(0, 100)}`)
      return null
    }
    return await res.json()
  } catch (err) {
    console.log('[transit-ch] fetch error:', err instanceof Error ? err.message : err)
    return null
  } finally {
    clearTimeout(timeout)
  }
}

function parseStations(data: unknown): Omit<TransitStation, 'departures'>[] {
  const raw = (data as { stations?: RawStation[] })?.stations
  if (!Array.isArray(raw)) return []

  const stations: Omit<TransitStation, 'departures'>[] = []
  for (const s of raw) {
    // The locations endpoint mixes in plain-address results; real stations have
    // an id, an icon (tram/bus/train/ship) and resolved coordinates.
    if (!s.id || !s.name || typeof s.distance !== 'number') continue
    const lat = s.coordinate?.x
    const lng = s.coordinate?.y
    if (typeof lat !== 'number' || typeof lng !== 'number') continue
    stations.push({
      id: s.id,
      name: s.name,
      distanceM: Math.round(s.distance),
      lat,
      lng,
      icon: s.icon ?? null,
    })
  }
  return stations.sort((a, b) => a.distanceM - b.distanceM)
}

function parseDepartures(data: unknown): TransitDeparture[] {
  const board = (data as { stationboard?: RawJourney[] })?.stationboard
  if (!Array.isArray(board)) return []

  const departures: TransitDeparture[] = []
  for (const j of board) {
    const time = j.stop?.departure
    if (!time || !j.to) continue
    const line = [j.category, j.number].filter(Boolean).join(' ').trim() || '—'
    departures.push({ line, to: j.to, time, delay: j.stop?.delay ?? null })
  }
  return departures
}

// Swiss transit density justifies a generous scale:
//  - Distance (max 60 pts): 100m or closer to a station is a full 60; fades to 0 at 1km.
//  - Frequency (max 40 pts): 12+ departures between 08:00 and 09:00 on a normal
//    weekday at the nearest station (≈ every 5 minutes) is a full 40. Beyond 1km
//    it fades too, to 0 at 2km: a busy station 5km away is no access.
// The timetable, not the hour after the search: a search at night or on a
// Sunday would otherwise score the same address lower than one on a Monday.
function computeScore(nearestDistanceM: number, departuresPeakHour: number): number {
  const distancePts = 60 * Math.max(0, Math.min(1, (1000 - nearestDistanceM) / 900))
  const reach = Math.max(0, Math.min(1, (2000 - nearestDistanceM) / 1000))
  const frequencyPts = 40 * reach * Math.max(0, Math.min(1, departuresPeakHour / 12))
  return Math.round(distancePts + frequencyPts)
}

/** The next Tuesday, Wednesday or Thursday that isn't around a national holiday, as YYYY-MM-DD */
function normalWeekday(now = new Date()): string {
  for (let i = 1; ; i++) {
    const iso = new Date(now.getTime() + i * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Europe/Zurich' })
    const weekday = new Date(`${iso}T12:00:00Z`).getUTCDay()
    const day = iso.slice(5)
    const holiday = day >= '12-22' || day <= '01-06' || day === '05-01' || day === '08-01'
    if (weekday >= 2 && weekday <= 4 && !holiday) return iso
  }
}

/** Departures from a station between 08:00 and 09:00 that day. Throws when unknown, so it is never cached. */
async function lookupPeakDepartures(stationId: string, date: string): Promise<number> {
  const data = await fetchJson(`${BASE}/stationboard?id=${encodeURIComponent(stationId)}&limit=${PEAK_LIMIT}&datetime=${date}%2008:00&fields[]=stationboard/stop/departure`)
  const board = (data as { stationboard?: RawJourney[] } | null)?.stationboard
  if (!Array.isArray(board)) throw new Error('no timetable')
  return board.filter(j => j.stop?.departure?.startsWith(`${date}T08:`)).length
}
const cachedPeakDepartures = unstable_cache(lookupPeakDepartures, ['transit-peak-v1'], { revalidate: 7 * 24 * 60 * 60 })

export async function GET(request: NextRequest) {
  const guard = await guardRequestOrGuest('transit-ch', 60, 20, 3600)
  if ('response' in guard) return guard.response

  const searchParams = request.nextUrl.searchParams
  const coords = parseCoords(searchParams.get('lat'), searchParams.get('lng'))

  if (!coords) {
    return NextResponse.json({ error: 'Valid Switzerland lat and lng are required' }, { status: 400 })
  }

  // Note: for this API, x is latitude and y is longitude.
  const locationsData = await fetchJson(`${BASE}/locations?x=${coords.lat}&y=${coords.lng}&type=station`)
  if (!Array.isArray((locationsData as { stations?: unknown } | null)?.stations)) {
    return NextResponse.json({ error: 'Swiss public transport data temporarily unavailable' }, { status: 502 })
  }

  const found = parseStations(locationsData)
  if (found.length === 0) {
    return NextResponse.json({
      available: true,
      score: 0,
      stationCount: 0,
      nearest: null,
      stations: [],
      message: 'No public transport stations found nearby',
    })
  }

  // Live departure boards for the closest stations, and how often the nearest
  // one is served on a normal weekday morning
  const boardTargets = found.slice(0, BOARD_STATIONS)
  const [peak, ...boards] = await Promise.all([
    cachedPeakDepartures(found[0].id, normalWeekday()).catch(() => null),
    ...boardTargets.map(s => fetchJson(`${BASE}/stationboard?id=${encodeURIComponent(s.id)}&limit=${BOARD_LIMIT}`)),
  ])
  // Without the timetable there is no score, and a failed lookup isn't "no departures"
  if (peak === null) {
    return NextResponse.json({ error: 'Swiss public transport data temporarily unavailable' }, { status: 502 })
  }

  const stations: TransitStation[] = boardTargets.map((s, i) => ({
    ...s,
    departures: parseDepartures(boards[i]),
  }))

  const nearest = stations[0]
  const stationCount = found.filter(s => s.distanceM <= STATION_RADIUS_M).length
  const score = computeScore(nearest.distanceM, peak)

  return NextResponse.json({
    available: true,
    score,
    stationCount,
    // The source lists the 10 nearest stations only
    stationCountIsMinimum: stationCount === found.length,
    radiusM: STATION_RADIUS_M,
    departuresPeakHour: peak,
    nearest,
    stations,
    source: 'transport.opendata.ch / Swiss public transport',
  })
}
