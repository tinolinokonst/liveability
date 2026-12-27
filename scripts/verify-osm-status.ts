/**
 * Checks that a failed OpenStreetMap lookup never reads as a number, that a
 * genuine 0 stays 0, and that reports stored before the two were told apart
 * are corrected when read (readStoredMetrics in lib/metrics.ts).
 *
 *   npx tsx scripts/verify-osm-status.ts
 */
import assert from 'node:assert/strict'
import { fetchFullMetrics, losesOsmData, missingAmenities, readStoredMetrics, withAmenities } from '../lib/metrics'
import { fetchAmenityScores } from '../lib/overpass'
import type { AddressMetrics } from '../lib/types'

const NONE = { trainStation: null, busStop: null, grocery: null, hospital: null, pharmacy: null, school: null, library: null, park: null, bank: null, dining: null, worship: null, parking: null, searchRadiusKm: 5 }

type Osm = 'failed' | 'http error' | 'offline' | 'none nearby'
let osm: Osm = 'failed'
globalThis.fetch = (async (input: string) => {
  const isOsm = input.startsWith('/api/overpass') || input.startsWith('/api/nearest')
  if (isOsm && osm === 'offline') throw new TypeError('fetch failed')
  if (isOsm && osm === 'http error') return new Response('', { status: 504 })
  if (input.startsWith('/api/overpass')) return Response.json(osm === 'failed' ? { elements: [], fallback: true, radius: 800 } : { elements: [], radius: 800 })
  if (input.startsWith('/api/nearest')) return Response.json({ ...NONE, status: osm === 'failed' ? 'error' : 'ok' })
  if (input.startsWith('/api/crime')) return Response.json({ incidentCount: 0, topIncidentTypes: [], safetyScore: 63, incidents: [] })
  if (input.startsWith('/api/airquality')) return Response.json({ aqi: 40, category: 'Good', score: 80, source: 'test' })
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
  assert.deepEqual(missingAmenities(none), [])
  // A genuine nothing-nearby survives being stored and read back
  assert.deepEqual(readStoredMetrics(none), none)

  for (const how of ['failed', 'http error', 'offline'] as const) {
    const m = await load(how)
    assert.equal(m.amenityStatus, 'error', how)
    assert.equal(m.nearestEssentials?.status, 'error', how)
    for (const [key, value] of Object.entries(m)) {
      if (/^(grocery|transit|park|school|healthcare|dining|gym|library|bank|worship|parking|green|walkability)(Count|Score)$/.test(key)) assert.equal(value, null, `${how}: ${key}`)
    }
    assert.equal(missingAmenities(m).length, 7, how)
    assert.ok(m.overallScore > none.overallScore, 'left out of the score, not counted as 0')
    assert.ok(losesOsmData(none, m) && !losesOsmData(m, none))
    // "Try again" brings back exactly the report a working search gives
    osm = 'none nearby'
    assert.equal(withAmenities(m, await fetchAmenityScores(47, 8, 800)).overallScore, none.overallScore)
  }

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
  const oldZero = { ...none, amenityStatus: undefined, nearestEssentials: undefined }
  assert.deepEqual(readStoredMetrics(oldZero), oldZero)

  console.log('OK: a failed lookup shows no number, a genuine 0 stays 0, old reports are corrected')
}

main().catch(err => { console.error(err); process.exit(1) })
