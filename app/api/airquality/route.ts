import { NextRequest, NextResponse } from 'next/server'
import { guardRequestOrGuest } from '@/lib/apiGuard'
import { parseCoords } from '@/lib/coords'
import { wmsPointValue } from '@/lib/geoAdmin'
import { categoryFor, scoreForAqi } from '@/lib/aqiScale'

// BAFU annual air pollution modeling layers (immission maps), sampled at the
// exact coordinate via WMS GetFeatureInfo. Values are µg/m³.
const LAYERS = {
  pm25: 'ch.bafu.luftreinhaltung-feinstaub_pm2_5',
  pm10: 'ch.bafu.luftreinhaltung-feinstaub_pm10',
  no2: 'ch.bafu.luftreinhaltung-stickstoffdioxid',
  o3: 'ch.bafu.luftreinhaltung-ozon',
}

// Swiss Ordinance on Air Pollution Control (OAPC/LRV) limit values, µg/m³.
// PM2.5/PM10/NO2: annual mean. O3: 98th percentile of ½h means (the layer's unit).
const LIMITS = { pm25: 10, pm10: 20, no2: 30, o3: 100 }

// Weighted composite of pollutant-to-limit ratios, scaled so that "at the Swiss
// limit across the board" lands at an index of 50 (the Good/Moderate boundary,
// matching the thresholds used client-side). All four or none: an index of
// three pollutants isn't comparable with everyone else's.
function computeIndex(r: { pm25: number | null; pm10: number | null; no2: number | null; o3: number | null }): number | null {
  if (r.pm25 === null || r.pm10 === null || r.no2 === null || r.o3 === null) return null
  const weighted =
    (r.pm25 / LIMITS.pm25) * 0.30 +
    (r.no2 / LIMITS.no2) * 0.25 +
    (r.o3 / LIMITS.o3) * 0.25 +
    (r.pm10 / LIMITS.pm10) * 0.20
  return Math.round(weighted * 50)
}

function buildResponse(aqi: number, source: string, pollutants?: Record<string, number | null>) {
  const category = categoryFor(aqi)
  const score = scoreForAqi(aqi)
  return {
    status: 'ok' as const,
    aqi,
    category,
    score,
    source,
    ...(pollutants ? { pollutants } : {}),
  }
}

async function fetchOpenMeteoFallback(lat: number, lng: number) {
  const url = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lng}&current=us_aqi`
  const data = await fetch(url, { next: { revalidate: 3600 }, signal: AbortSignal.timeout(8000) })
    .then(res => (res.ok ? res.json() : null))
    .catch(() => null)
  const aqi = data?.current?.us_aqi
  if (typeof aqi !== 'number') return null
  return buildResponse(Math.round(aqi), 'Open-Meteo Air Quality API')
}

export async function GET(request: NextRequest) {
  // Guests: 40, not a third of 60, because one search calls this twice (the
  // address and the city reference), so a guest still gets ~20 searches an hour
  const guard = await guardRequestOrGuest('airquality', 60, 40, 3600)
  if ('response' in guard) return guard.response

  const searchParams = request.nextUrl.searchParams
  const coords = parseCoords(searchParams.get('lat'), searchParams.get('lng'))

  if (!coords) {
    return NextResponse.json({ error: 'Valid Switzerland lat and lng are required' }, { status: 400 })
  }

  // Primary: BAFU annual air pollution modeling sampled at the coordinate
  const [pm25, pm10, no2, o3] = await Promise.all([
    wmsPointValue(LAYERS.pm25, coords.lat, coords.lng),
    wmsPointValue(LAYERS.pm10, coords.lat, coords.lng),
    wmsPointValue(LAYERS.no2, coords.lat, coords.lng),
    wmsPointValue(LAYERS.o3, coords.lat, coords.lng),
  ])

  const values = {
    pm25: pm25.ok ? pm25.value : null,
    pm10: pm10.ok ? pm10.value : null,
    no2: no2.ok ? no2.value : null,
    o3: o3.ok ? o3.value : null,
  }

  const index = computeIndex(values)
  if (index !== null) {
    return NextResponse.json(
      buildResponse(index, 'Swiss Federal Office for the Environment (BAFU), annual air quality modeling', values)
    )
  }

  // Fallback: Open-Meteo real-time US AQI
  const failed = [pm25, pm10, no2, o3].some(r => !r.ok)
  console.log(`[airquality] BAFU layers ${failed ? 'failed' : 'have no complete data here'}, falling back to Open-Meteo`)
  const fallback = await fetchOpenMeteoFallback(coords.lat, coords.lng)
  if (fallback) return NextResponse.json(fallback)
  if (!failed) return NextResponse.json({ status: 'no_data' })

  return NextResponse.json({ error: 'AQI fetch failed' }, { status: 502 })
}
