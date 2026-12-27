import { AsyncLocalStorage } from 'node:async_hooks'
import { unstable_cache } from 'next/cache'
import { NextRequest, NextResponse } from 'next/server'
import { guardRequestOrGuest, guestDailyQuota } from '@/lib/apiGuard'
import { parseCoords } from '@/lib/coords'

// Swiss range for max annual rooftop sunshine hours, used to scale to a 0-100 score.
// Sampled from the Google Solar API at the city centres this app covers: Lugano
// 1001, Basel 1115, Zürich 1179, Geneva 1244, Lausanne 1266, Bern 1273 h/yr.
//
// The original 1000-2200 bounds were a US range that put every Swiss address in
// the bottom quarter. A first pass at 950-1500 still topped out at 59/100
// nationally, which is below the 70 that the UI labels "Good" — so no Swiss
// address could earn a good rating no matter how sunny. The 1350 ceiling maps
// the real national spread onto the full width of the scale: sunny Bern lands
// around 81, shaded Lugano around 13.
const MIN_HOURS = 950
const MAX_HOURS = 1350

/** Google has no data for this building. A failed lookup is an error, never this. */
const NO_DATA = { status: 'no_data', score: null, hoursPerYear: null, available: false, message: 'Google has no solar data for this building' } as const

// Google Solar is billed per call: all guests together get this many a day.
// Once spent, guests see "Temporarily unavailable" (the search still works);
// signed-in users are never affected.
const GUEST_DAILY_CAP = 1000

type SolarResult = { status: 'ok'; score: number; hoursPerYear: number; available: true } | typeof NO_DATA

/** Thrown for anything to retry rather than cache: quota, 429, 5xx, network */
class SolarRetry extends Error {}

// Whether this request is a guest's. Kept out of the cache key (so guests and
// signed-in users share one cached result per building), but read on a cache
// miss, where the billed call happens.
const caller = new AsyncLocalStorage<{ guest: boolean }>()

async function lookupSolar(lat: number, lng: number): Promise<SolarResult> {
  const apiKey = process.env.GOOGLE_MAPS_SERVER_KEY
  if (!apiKey) throw new SolarRetry('GOOGLE_MAPS_SERVER_KEY is not configured')
  // Only real (billed) calls draw from the guests' daily budget; cached answers are free
  if (caller.getStore()?.guest && !(await guestDailyQuota('sunlight', GUEST_DAILY_CAP))) {
    throw new SolarRetry('guest daily budget spent')
  }

  const url = `https://solar.googleapis.com/v1/buildingInsights:findClosest?location.latitude=${lat}&location.longitude=${lng}`
  let res: Response
  try {
    // The key goes in a header, never the URL (URLs end up in logs). no-store:
    // the raw response is over Next's 2 MB data-cache limit; the parsed result is cached below
    res = await fetch(url, { cache: 'no-store', headers: { 'X-Goog-Api-Key': apiKey } })
  } catch (err) {
    throw new SolarRetry(err instanceof Error ? err.message : 'fetch failed')
  }

  // 404: no building near this point. That doesn't change, so it's cached like an answer
  if (res.status === 404) return NO_DATA
  if (!res.ok) throw new SolarRetry(`status ${res.status}`)

  const data = await res.json()
  const hours = data?.solarPotential?.maxSunshineHoursPerYear
  if (typeof hours !== 'number') return NO_DATA

  const score = Math.round(Math.max(0, Math.min(100, ((hours - MIN_HOURS) / (MAX_HOURS - MIN_HOURS)) * 100)))
  return { status: 'ok', score, hoursPerYear: Math.round(hours), available: true }
}

// Rooftop sunshine is a long-term building property: one billed call per
// building a month. Keyed on the coordinate rounded to ~1 m; anything thrown
// is never stored, so failures and spent budgets are retried next time.
const cachedSolar = unstable_cache(lookupSolar, ['google-solar-v2'], { revalidate: 30 * 24 * 60 * 60 })

export async function GET(request: NextRequest) {
  const guard = await guardRequestOrGuest('sunlight', 60, 20, 3600)
  if ('response' in guard) return guard.response

  const searchParams = request.nextUrl.searchParams
  const coords = parseCoords(searchParams.get('lat'), searchParams.get('lng'))

  if (!coords) {
    return NextResponse.json({ error: 'Valid Switzerland lat and lng are required' }, { status: 400 })
  }

  const lat = Math.round(coords.lat * 1e5) / 1e5
  const lng = Math.round(coords.lng * 1e5) / 1e5
  try {
    const result = await caller.run({ guest: guard.user === null }, () => cachedSolar(lat, lng))
    return NextResponse.json(result)
  } catch (err) {
    console.log('Solar API lookup failed:', err instanceof Error ? err.message : err)
    return NextResponse.json({ error: 'Solar data temporarily unavailable' }, { status: 502 })
  }
}
