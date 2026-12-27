/**
 * Checks that a failed lookup (OpenStreetMap, air, safety, noise) never reads as a number, that a
 * genuine 0 stays 0, and that reports stored before the two were told apart
 * are corrected when read (readStoredMetrics in lib/metrics.ts).
 *
 *   npx tsx scripts/verify-osm-status.ts
 */
import assert from 'node:assert/strict'
import { fetchFullMetrics, hasFailedSource, lostSources, missingMetrics, readStoredMetrics, withAmenities } from '../lib/metrics'
import { fetchAmenityScores } from '../lib/overpass'
import type { AddressMetrics } from '../lib/types'

const NONE = { trainStation: null, busStop: null, grocery: null, hospital: null, pharmacy: null, school: null, library: null, park: null, bank: null, dining: null, worship: null, parking: null, searchRadiusKm: 5 }

type Osm = 'failed' | 'http error' | 'offline' | 'none nearby'
let osm: Osm = 'failed'
let airDown = false
let crimeDown = false
globalThis.fetch = (async (input: string) => {
  const isOsm = input.startsWith('/api/overpass') || input.startsWith('/api/nearest')
  if (isOsm && osm === 'offline') throw new TypeError('fetch failed')
  if (isOsm && osm === 'http error') return new Response('', { status: 504 })
  if (input.startsWith('/api/overpass')) return Response.json(osm === 'failed' ? { elements: [], fallback: true, radius: 800 } : { elements: [], radius: 800 })
  if (input.startsWith('/api/nearest')) return Response.json({ ...NONE, status: osm === 'failed' ? 'error' : 'ok' })
  if (input.startsWith('/api/crime')) return Response.json(crimeDown ? { error: 'x' } : { status: 'ok', incidentCount: 0, topIncidentTypes: [], safetyScore: 63, incidents: [] }, { status: crimeDown ? 502 : 200 })
  if (input.startsWith('/api/airquality')) return Response.json(airDown ? { error: 'x' } : { status: 'ok', aqi: 40, category: 'Good', score: 80, source: 'test' }, { status: airDown ? 503 : 200 })
  if (input.startsWith('/api/noise')) return Response.json({ status: 'ok', score: 70, level: 'Moderate', nearestRoad: null, available: true, db: 54, source: 'sonBASE' })
  return new Response('', { status: 503 })
}) as typeof fetch

const load = (how: Osm) => {
  osm = how
  return fetchFullMetrics('Test', { lat: 47, lng: 8, formattedAddress: 'Test' }, 800, 'id')
}

async function main() {
  const none = await load('none nearby')
  assert.equal(none.amenityStatus, 'ok')
  assert.equal(none.groceryCount, 0)
  assert.equal(none.groceryScore, 0)
  assert.equal(none.nearestEssentials?.status, 'ok')
  assert.deepEqual(missingMetrics(none).map(x => x.label), ['sunlight'])
  // A genuine nothing-nearby survives being stored and read back
  assert.deepEqual(readStoredMetrics(none), none)

  for (const how of ['failed', 'http error', 'offline'] as const) {
    const m = await load(how)
    assert.equal(m.amenityStatus, 'error', how)
    assert.equal(m.nearestEssentials?.status, 'error', how)
    for (const [key, value] of Object.entries(m)) {
      if (/^(grocery|transit|park|school|healthcare|dining|gym|library|bank|worship|parking|green|walkability)(Count|Score)$/.test(key)) assert.equal(value, null, `${how}: ${key}`)
    }
    assert.equal(missingMetrics(m).length, 8, how)
    // Amenities are over half of the score's weight: without them there is none
    assert.equal(m.overallScore, null, how)
    assert.deepEqual(lostSources(none, m), ['nearby places', 'nearest essentials'])
    assert.deepEqual(lostSources(m, none), [])
    // "Try again" brings back exactly the report a working search gives
    osm = 'none nearby'
    assert.equal(withAmenities(m, await fetchAmenityScores(47, 8, 800)).overallScore, none.overallScore)
  }

  // Air and safety down: no figure, left out of the score, and not ranked against a complete one
  airDown = crimeDown = true
  const partial = await load('none nearby')
  airDown = crimeDown = false
  assert.equal(partial.aqi, null)
  assert.equal(partial.aqiStatus, 'error')
  assert.equal(partial.safetyScore, null)
  assert.equal(partial.safetyStatus, 'error')
  assert.deepEqual(lostSources(none, partial), ['air quality', 'safety'])
  assert.ok(hasFailedSource(partial))

  // The other look-alikes stored before 2026-12-27 (readStoredMetrics lists them)
  const old2 = (fields: object) => readStoredMetrics({ ...none, ...fields } as AddressMetrics)
  assert.equal(old2({ safetyStatus: undefined, safetyScore: 60, safetyNote: 'Safety data unavailable' }).safetyScore, null)
  assert.equal(old2({ safetyStatus: undefined, safetyScore: 60, safetyNote: 'Canton-level (BE)' }).safetyScore, 60)
  assert.equal(old2({ aqi: -9999, aqiStatus: undefined }).aqi, null)
  const noise = (n: object) => old2({ noise: { available: true, nearestRoad: null, level: 'Quiet', ...n } }).noise
  assert.equal(noise({ score: 92, db: null, source: 'x (sonBASE)' })?.status, 'no_data')
  assert.equal(noise({ score: 92, db: 47.4, source: 'x (sonBASE)' })?.score, 92)
  assert.equal(noise({ score: 100, source: 'OpenStreetMap' })?.status, 'error')
  assert.equal(old2({ transitScore: 5, transitCh: { available: true, score: 5, stationCount: 0, nearest: null, stations: [] } }).transitScore, 0)

  // As stored before 2026-12-27: 0 found with a neutral 50, and no status
  const failed = await load('failed')
  const old = { ...failed, amenityStatus: undefined, nearestEssentials: { ...NONE, searchRadiusKm: 15 }, overallScore: 57 } as Record<string, unknown>
  for (const key of Object.keys(old)) {
    if (/Count$/.test(key) && old[key] === null) old[key] = 0
    if (/Score$/.test(key) && old[key] === null) old[key] = 50
  }
  const read = readStoredMetrics(old as unknown as AddressMetrics)
  assert.equal(read.amenityStatus, 'error')
  assert.equal(read.groceryCount, null)
  assert.equal(read.transitScore, null)
  assert.equal(read.nearestEssentials?.status, 'error')
  assert.equal(read.overallScore, failed.overallScore)

  // An old report with a genuine 0 (scored 0) is left as it was
  const oldZero = { ...none, amenityStatus: undefined, nearestEssentials: undefined } as AddressMetrics
  assert.deepEqual(readStoredMetrics(oldZero), oldZero)

  console.log('OK: a failed lookup shows no number, a genuine 0 stays 0, old reports are corrected')
}

main().catch(err => { console.error(err); process.exit(1) })
