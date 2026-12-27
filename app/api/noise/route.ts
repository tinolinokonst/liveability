import { NextRequest, NextResponse } from 'next/server'
import { guardRequestOrGuest } from '@/lib/apiGuard'
import { parseCoords } from '@/lib/coords'
import { roundKm } from '@/lib/format'
import { wmsPointValue } from '@/lib/geoAdmin'
import { askOverpass } from '@/lib/overpassServer'

// Primary source: sonBASE road traffic noise (modeled dB values), published by the
// Swiss Federal Office for the Environment (BAFU) and sampled per coordinate via
// the geo.admin.ch WMS. Fallback: the original OSM road-proximity estimate.
const SONBASE_DAY = 'ch.bafu.laerm-strassenlaerm_tag'
const SONBASE_NIGHT = 'ch.bafu.laerm-strassenlaerm_nacht'
const SONBASE_SOURCE = 'Swiss Federal Office for the Environment (sonBASE)'

const TIMEOUT_MS = 10000
const RADIUS_METERS = 200

// Higher weight = noisier road type. Used to penalize the noise score based on
// road classification and how close the nearest segment is. (OSM fallback only.)
const ROAD_WEIGHTS: Record<string, number> = {
  motorway: 90,
  motorway_link: 80,
  trunk: 80,
  trunk_link: 70,
  primary: 65,
  primary_link: 55,
  secondary: 45,
  secondary_link: 35,
  tertiary: 30,
  tertiary_link: 25,
  unclassified: 15,
  residential: 12,
  living_street: 8,
  service: 6,
}

interface OverpassWay {
  tags?: Record<string, string>
  geometry?: { lat: number; lon: number }[]
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371
  const dLat = ((lat2 - lat1) * Math.PI) / 180
  const dLon = ((lon2 - lon1) * Math.PI) / 180
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

function levelForScore(score: number): string {
  if (score >= 80) return 'Quiet'
  if (score >= 50) return 'Moderate'
  return 'Loud'
}

// Map a modeled daytime road noise level (dB) to a 0-100 score:
// 45 dB or less scores 100, 75 dB or more scores 0.
function scoreForDb(db: number): number {
  return Math.round(Math.max(0, Math.min(100, ((75 - db) * 100) / 30)))
}

async function osmFallback(lat: number, lng: number) {
  const classes = Object.keys(ROAD_WEIGHTS).join('|')
  const query = `[out:json][timeout:25];
(
  way["highway"~"^(${classes})$"](around:${RADIUS_METERS},${lat},${lng});
);
out geom tags;`

  const data = await askOverpass<OverpassWay>(query, TIMEOUT_MS)
  if (!data) return null
  const ways = data.elements

  let worstScore = 100
  let nearestRoad: { name: string; distanceKm: number; classification: string } | null = null
  let nearestDistance = Infinity

  for (const way of ways) {
    const highway = way.tags?.highway
    const weight = highway ? ROAD_WEIGHTS[highway] : undefined
    if (!weight || !way.geometry?.length) continue

    let minDistanceKm = Infinity
    for (const point of way.geometry) {
      const d = haversineKm(lat, lng, point.lat, point.lon)
      if (d < minDistanceKm) minDistanceKm = d
    }

    if (minDistanceKm > RADIUS_METERS / 1000) continue

    const penalty = weight * (1 - minDistanceKm / (RADIUS_METERS / 1000))
    const candidateScore = 100 - penalty
    if (candidateScore < worstScore) worstScore = candidateScore

    if (minDistanceKm < nearestDistance) {
      nearestDistance = minDistanceKm
      nearestRoad = {
        name: way.tags?.name || 'Unnamed road',
        distanceKm: roundKm(minDistanceKm),
        classification: highway!,
      }
    }
  }

  // Every address has a road of some kind within 200 m: finding none means the
  // map is incomplete here, not that it is silent
  if (!nearestRoad) return null

  const score = Math.round(Math.max(0, Math.min(100, worstScore)))
  return {
    status: 'ok',
    score,
    level: levelForScore(score),
    nearestRoad,
    available: true,
    source: 'OpenStreetMap road-proximity estimate',
  }
}

export async function GET(request: NextRequest) {
  const guard = await guardRequestOrGuest('noise', 60, 20, 3600)
  if ('response' in guard) return guard.response

  const searchParams = request.nextUrl.searchParams
  const coords = parseCoords(searchParams.get('lat'), searchParams.get('lng'))

  if (!coords) {
    return NextResponse.json({ error: 'Valid Switzerland lat and lng are required' }, { status: 400 })
  }

  const { lat, lng } = coords

  // Primary: sonBASE modeled road noise (day + night)
  const [day, night] = await Promise.all([
    wmsPointValue(SONBASE_DAY, lat, lng),
    wmsPointValue(SONBASE_NIGHT, lat, lng),
  ])

  if (day.ok) {
    if (day.value !== null) {
      const score = scoreForDb(day.value)
      return NextResponse.json({
        status: 'ok',
        score,
        level: levelForScore(score),
        nearestRoad: null,
        available: true,
        db: Math.round(day.value * 10) / 10,
        dbNight: night.ok && night.value !== null ? Math.round(night.value * 10) / 10 : null,
        source: SONBASE_SOURCE,
      })
    }

    // No value here. The layer goes down to a few dB beside quiet roads, so
    // this isn't "quiet": the spot wasn't modelled (car-free resorts such as
    // Zermatt and Wengen, lakes, Liechtenstein).
    return NextResponse.json({
      status: 'no_data',
      score: null,
      level: null,
      nearestRoad: null,
      available: false,
      source: SONBASE_SOURCE,
      message: 'The federal noise map has no road noise value for this spot.',
    })
  }

  // Fallback: OSM road-proximity estimate
  console.log('[noise] sonBASE query failed, falling back to OSM estimate')
  const fallback = await osmFallback(lat, lng)
  if (fallback) return NextResponse.json(fallback)

  return NextResponse.json({ error: 'Noise data temporarily unavailable' }, { status: 502 })
}
