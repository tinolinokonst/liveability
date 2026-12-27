import { AQIResult } from './airquality'
import { compositeScore } from './composite'
import { riskPenalty } from './risks'
import { NEAREST_UNAVAILABLE } from './nearest'
import { unavailableAmenities } from './overpass'
import { providersFor } from './providers'
import { COUNTRIES, countryOf } from './country'
import type { MissingInput } from './scoreSummary'
import { AddressMetrics, AmenityScores, CrimeResult, DemographicsResult, GeoLocation, MetricStatus, NearestEssentials, NoiseResult, RisksResult, SunlightResult, TransitCHResult } from './types'

// Single source of truth for an address's headline score.
//
// This used to be computed twice: a nine-metric version here (which is what got
// persisted to saved_addresses) and an eleven-metric version in AddressResults
// (which is what the user actually saw). They disagreed — a Zürich address read
// 88 in one place and 82 in the other, and the number you saved was not the
// number on screen. The eleven-metric weighting won, because leaving sunlight
// and noise out of the score while still showing them as metrics was the bug.
const WEIGHTS = {
  aqi: 0.18,
  walkability: 0.18,
  grocery: 0.08,
  transit: 0.08,
  green: 0.08,
  school: 0.05,
  healthcare: 0.08,
  dining: 0.04,
  safety: 0.10,
  sunlight: 0.05,
  noise: 0.04,
} as const

// Shared with the US score (lib/usScore.ts)
export { compositeScore }

/** The part of a report that comes from the OpenStreetMap amenity search */
function amenityFields(amenity: AmenityScores, transitCh: TransitCHResult | undefined) {
  const { status, ...fields } = amenity
  return {
    ...fields,
    amenityStatus: status,
    // Prefer the live Swiss public transport score (distance + departure frequency)
    // over the OSM stop-count score when available
    transitScore: transitCh?.available && transitCh.score !== null ? transitCh.score : amenity.transitScore,
  }
}

/** Null when less than half of the weight was measured, as for the US score (lib/usScore.ts) */
function overallScore(m: Omit<AddressMetrics, 'overallScore'>): number | null {
  const parts: Array<[number | null | undefined, number]> = [
    [m.aqiScore, WEIGHTS.aqi],
    [m.walkabilityScore, WEIGHTS.walkability],
    [m.groceryScore, WEIGHTS.grocery],
    [m.transitScore, WEIGHTS.transit],
    [m.greenScore, WEIGHTS.green],
    [m.schoolScore, WEIGHTS.school],
    [m.healthcareScore, WEIGHTS.healthcare],
    [m.diningScore, WEIGHTS.dining],
    [m.safetyScore, WEIGHTS.safety],
    [m.sunlight?.available ? m.sunlight.score : null, WEIGHTS.sunlight],
    [m.noise?.available ? m.noise.score : null, WEIGHTS.noise],
  ]
  const weight = (of: typeof parts) => of.reduce((sum, [, w]) => sum + w, 0)
  if (weight(parts.filter(([score]) => score != null)) < weight(parts) / 2) return null
  // Risks are penalties only, applied after the weighted mean (see lib/risks.ts):
  // a hazard zone or contaminated site lowers the score, missing data never does
  return Math.max(0, compositeScore(parts) - riskPenalty(m.risks))
}

export function airFields(aqi: AQIResult) {
  return { aqi: aqi.aqi, aqiCategory: aqi.category, aqiScore: aqi.score, aqiSource: aqi.source, aqiStatus: aqi.status }
}

export function safetyFields(crime: CrimeResult) {
  return {
    crimeIncidentCount: crime.incidentCount,
    crimeTopTypes: crime.topIncidentTypes,
    crimeIncidents: crime.incidents,
    safetyScore: crime.safetyScore,
    safetyStatus: crime.status,
    safetyNote: crime.note,
    stateCrimeContext: crime.stateContext,
  }
}

/** The report with some of its sources replaced, and the score worked out again */
export function withSources(metrics: AddressMetrics, fields: Partial<AddressMetrics>): AddressMetrics {
  const next = { ...metrics, ...fields }
  return { ...next, overallScore: overallScore(next) }
}

/** The report with its Swiss public transport lookup replaced */
export function withTransit(metrics: AddressMetrics, transitCh: TransitCHResult): AddressMetrics {
  return withSources(metrics, { transitCh, ...(transitCh.available && transitCh.score !== null ? { transitScore: transitCh.score } : {}) })
}

/** The report with its amenity search replaced, and the score worked out again */
export function withAmenities(metrics: AddressMetrics, amenity: AmenityScores): AddressMetrics {
  return withSources(metrics, amenityFields(amenity, metrics.transitCh))
}

/** The scored metrics the score had to leave out, and why */
export function missingMetrics(m: AddressMetrics): MissingInput[] {
  const out: MissingInput[] = []
  if (m.amenityStatus === 'error') {
    for (const label of ['walkability', 'grocery access', 'green space', 'schools', 'healthcare', 'dining']) out.push({ label, reason: 'temporarily unavailable' })
    // Transit has its own source, and only falls back to OpenStreetMap
    if (m.transitScore === null) out.push({ label: 'transit access', reason: 'temporarily unavailable' })
  }
  const add = (label: string, score: number | null | undefined, status: MetricStatus | undefined) => {
    if (score == null) out.push({ label, reason: status === 'error' ? 'temporarily unavailable' : 'no data here' })
  }
  add('air quality', m.aqiScore, m.aqiStatus)
  add('safety', m.safetyScore, m.safetyStatus)
  add('noise', m.noise?.available ? m.noise.score : null, m.noise?.status)
  add('sunlight', m.sunlight?.available ? m.sunlight.score : null, m.sunlight?.status)
  return out
}

/** A scored source didn't answer: this score isn't the same measure as a complete one, so the two aren't ranked */
export function hasFailedSource(m: AddressMetrics): boolean {
  return missingMetrics(m).some(x => x.reason === 'temporarily unavailable')
    || m.risks?.hazards.status === 'error' || m.risks?.contamination.status === 'error' || m.risks?.radon?.status === 'error'
}

/**
 * A stored report as it should be read today. Before 2026-12-27 several failed
 * or empty lookups were stored as ordinary-looking figures, which also went
 * into the overall score. Each has a signature no real result can have:
 *  - a failed amenity search: 0 found with a neutral score of 50 (a real 0 scores 0)
 *  - a failed safety lookup: a score of 60 with a "data unavailable" note
 *  - no value on the federal noise map: "Quiet", 92, without a dB value
 *  - a failed road search behind the noise estimate: 100 with no road at all
 *  - no station found: a transit score of 5
 *  - an air-quality filler value: a negative index
 * A failed nearest search was stored as nothing found in any category.
 */
export function readStoredMetrics(stored: AddressMetrics): AddressMetrics {
  let m = stored
  if (m.aqi != null && m.aqi < 0) {
    m = withSources(m, { aqi: null, aqiCategory: null, aqiScore: null, aqiStatus: 'error' })
  }
  if (m.safetyStatus === undefined && /data unavailable/i.test(m.safetyNote ?? '')) {
    m = withSources(m, { safetyScore: null, safetyStatus: 'error', safetyNote: undefined })
  }
  if (m.noise && m.noise.status === undefined) {
    const { available, score, db, source, nearestRoad } = m.noise
    const blank = { score: null, level: null, nearestRoad: null, available: false, source }
    if (!available) m = { ...m, noise: { ...m.noise, status: 'error' } }
    else if (score === 92 && db == null && source?.includes('sonBASE')) {
      m = withSources(m, { noise: { ...blank, status: 'no_data', message: 'The federal noise map has no road noise value for this spot.' } })
    } else if (score === 100 && db == null && !nearestRoad) {
      m = withSources(m, { noise: { ...blank, status: 'error', message: 'Noise data temporarily unavailable' } })
    }
  }
  if (m.transitCh?.available && m.transitCh.stationCount === 0 && !m.transitCh.nearest && m.transitCh.score === 5) {
    m = withTransit(m, { ...m.transitCh, score: 0 })
  }
  if (m.amenityStatus === undefined && m.groceryCount === 0 && m.groceryScore === 50) {
    m = withAmenities(m, unavailableAmenities(m.radius ?? 800))
  }
  const ess = m.nearestEssentials
  if (ess && ess.status === undefined) {
    const found = Object.values(ess).some(v => v !== null && typeof v === 'object')
    m = { ...m, nearestEssentials: found ? { ...ess, status: 'ok' } : NEAREST_UNAVAILABLE }
  }
  return m
}

/**
 * The sources a refresh failed to load although the stored report has them:
 * such a refresh isn't worth storing over it. Empty when nothing is lost.
 */
export function lostSources(stored: AddressMetrics, fresh: AddressMetrics): string[] {
  const failed = (status: string | undefined) => status === 'error' || status === 'unavailable'
  const out: string[] = []
  const check = (label: string, before: { status?: string } | undefined, after: { status?: string } | undefined) => {
    if (before && !failed(before.status) && failed(after?.status)) out.push(label)
  }
  check('nearby places', { status: stored.amenityStatus }, { status: fresh.amenityStatus })
  check('nearest essentials', stored.nearestEssentials, fresh.nearestEssentials)
  check('air quality', { status: stored.aqiStatus }, { status: fresh.aqiStatus })
  check('safety', { status: stored.safetyStatus }, { status: fresh.safetyStatus })
  if (stored.noise?.available) check('noise', stored.noise, fresh.noise)
  if (stored.sunlight?.available) check('sunlight', stored.sunlight, fresh.sunlight)
  if (stored.transitCh?.available && !fresh.transitCh?.available) out.push('public transport')
  if (stored.censusData?.available && !fresh.censusData?.available) out.push('commune')
  const RISKS: Array<[keyof RisksResult, string]> = [
    ['hazards', 'natural hazards'], ['contamination', 'contaminated sites'], ['radon', 'radon'],
    ['runoff', 'surface runoff'], ['hail', 'hail'], ['earthquake', 'earthquake'], ['windstorm', 'windstorm'],
  ]
  for (const [key, label] of RISKS) check(label, stored.risks?.[key], fresh.risks?.[key])
  return out
}

export function buildMetrics(
  address: string,
  location: GeoLocation,
  aqiData: AQIResult,
  amenityData: AmenityScores,
  crimeData: CrimeResult,
  sunlightData: SunlightResult,
  noiseData: NoiseResult,
  censusData: DemographicsResult,
  nearestEssentials: NearestEssentials | undefined,
  transitCh?: TransitCHResult,
  id?: string,
  risks?: RisksResult
): AddressMetrics {
  const metrics: Omit<AddressMetrics, 'overallScore'> = {
    id: id ?? crypto.randomUUID(),
    address,
    location,
    ...airFields(aqiData),
    ...amenityFields(amenityData, transitCh),
    ...safetyFields(crimeData),
    fetchedAt: new Date().toISOString(),
    sunlight: sunlightData,
    noise: noiseData,
    censusData,
    nearestEssentials,
    transitCh,
    risks,
  }
  return { ...metrics, overallScore: overallScore(metrics) }
}

export async function fetchFullMetrics(
  address: string,
  location: GeoLocation,
  radius: number = 800,
  id?: string,
  /** Address-level risks; off for areas, where a single centre point would mislead */
  includeRisks = false,
  /** RADON_ENABLED, from useFeatureFlags */
  includeRadon = false
): Promise<AddressMetrics> {
  // Same country routing as the address search (lib/providers.ts)
  const providers = providersFor(countryOf(location))
  if (!providers) throw new Error(`Scores for addresses in ${COUNTRIES[countryOf(location)].name} are coming soon`)
  const { lat, lng } = location

  const [aqi, amenity, crime, sunlight, noise, census, nearest, transitCh, risks] = await Promise.all([
    providers.airQuality(lat, lng),
    providers.amenities(lat, lng, radius),
    providers.safety(lat, lng),
    providers.sunlight(lat, lng),
    providers.noise(lat, lng),
    providers.community(lat, lng),
    providers.nearestEssentials(lat, lng),
    providers.transit(lat, lng),
    includeRisks ? providers.risks(lat, lng, { radon: includeRadon }) : Promise.resolve(undefined),
  ])

  return buildMetrics(address, location, aqi, amenity, crime, sunlight, noise, census, nearest, transitCh, id, risks)
}
