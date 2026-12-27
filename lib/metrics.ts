import { AQIResult } from './airquality'
import { compositeScore } from './composite'
import { riskPenalty } from './risks'
import { NEAREST_UNAVAILABLE } from './nearest'
import { unavailableAmenities } from './overpass'
import { providersFor } from './providers'
import { COUNTRIES, countryOf } from './country'
import type { MissingInput } from './scoreSummary'
import { AddressMetrics, AmenityScores, CrimeResult, DemographicsResult, GeoLocation, NearestEssentials, NoiseResult, RisksResult, SunlightResult, TransitCHResult } from './types'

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

function overallScore(m: Omit<AddressMetrics, 'overallScore'>): number {
  const baseScore = compositeScore([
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
  ])
  // Risks are penalties only, applied after the weighted mean (see lib/risks.ts):
  // a hazard zone or contaminated site lowers the score, missing data never does
  return Math.max(0, baseScore - riskPenalty(m.risks))
}

/** The report with its amenity search replaced, and the score worked out again */
export function withAmenities(metrics: AddressMetrics, amenity: AmenityScores): AddressMetrics {
  const next = { ...metrics, ...amenityFields(amenity, metrics.transitCh) }
  return { ...next, overallScore: overallScore(next) }
}

/** The scored amenities the score had to leave out because the search failed */
export function missingAmenities(m: AddressMetrics): MissingInput[] {
  if (m.amenityStatus !== 'error') return []
  const labels = ['walkability', 'grocery access', 'green space', 'schools', 'healthcare', 'dining']
  // Transit has its own source, and only falls back to OpenStreetMap
  if (m.transitScore === null) labels.push('transit access')
  return labels.map(label => ({ label, reason: 'temporarily unavailable' }))
}

/**
 * A stored report as it should be read today. Before 2026-12-27 a failed
 * amenity search was stored as 0 found with a neutral score of 50, which also
 * went into the overall score; a real 0 scores 0, so the pair is unmistakable.
 * A failed nearest search was stored as nothing found in any category.
 */
export function readStoredMetrics(stored: AddressMetrics): AddressMetrics {
  let m = stored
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

/** A refresh that lost OpenStreetMap data the stored report has: not worth storing over it */
export function losesOsmData(stored: AddressMetrics, fresh: AddressMetrics): boolean {
  const lost = (before: string | undefined, after: string | undefined) => before !== 'error' && after === 'error'
  return lost(stored.amenityStatus, fresh.amenityStatus)
    || (stored.nearestEssentials !== undefined && lost(stored.nearestEssentials.status, fresh.nearestEssentials?.status))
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
    aqi: aqiData.aqi,
    aqiCategory: aqiData.category,
    aqiScore: aqiData.score,
    aqiSource: aqiData.source,
    ...amenityFields(amenityData, transitCh),
    crimeIncidentCount: crimeData.incidentCount,
    crimeTopTypes: crimeData.topIncidentTypes,
    safetyScore: crimeData.safetyScore,
    safetyNote: crimeData.note,
    fetchedAt: new Date().toISOString(),
    crimeIncidents: crimeData.incidents,
    stateCrimeContext: crimeData.stateContext,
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
