// Country routing for address metrics.
//
// Every metric sits behind one shared interface, with a provider per country.
// The Swiss providers are exactly the functions the app has always called, so
// routing through here changes nothing for Swiss addresses. US providers are
// added one metric at a time in later sessions; until a country has all of
// them, its addresses resolve (with Census FIPS codes for the US) but aren't
// scored — partial scores would be misleading.
//
// US environment and risk metrics (air, weather, noise, sunlight, risks) are
// available now and shown per card, unscored overall. Their results keep the
// sources' own units and statuses (lib/types.ts, "United States"), so they
// sit behind their own interface below rather than the Swiss-shaped one; the
// adapters into MetricProviders come with the US composite score.

import { fetchAQI, AQIResult } from './airquality'
import { fetchAmenityScores } from './overpass'
import { fetchCrimeScore } from './crime'
import { fetchSunlight } from './sunlight'
import { fetchNoiseEstimate } from './noise'
import { fetchCensus } from './census'
import { fetchNearestEssentials } from './nearest'
import { fetchTransitCh } from './transitCh'
import { fetchRisks } from './risks'
import { nearestArea } from './neighborhoods'
import {
  fetchUsAirQuality,
  fetchUsBroadband,
  fetchUsCommunity,
  fetchUsRent,
  fetchUsSafety,
  fetchUsFoodAccess,
  fetchUsHealth,
  fetchUsNoise,
  fetchUsRisks,
  fetchUsSchools,
  fetchUsSunlight,
  fetchUsTransit,
  fetchUsWalkability,
  fetchUsWeather,
} from './usMetrics'
import type { CountryCode } from './country'
import type {
  AmenityScores,
  CrimeResult,
  DemographicsResult,
  NearestEssentials,
  NoiseResult,
  RisksResult,
  SunlightResult,
  TransitCHResult,
  UsAirQualityResult,
  UsBroadbandResult,
  UsCommunityResult,
  UsRentResult,
  UsSafetyResult,
  UsFoodAccessResult,
  UsHealthResult,
  UsNoiseResult,
  UsSchoolsResult,
  UsTransitResult,
  UsWalkabilityResult,
  UsRisksResult,
  UsSunlightResult,
  UsWeatherResult,
} from './types'

export interface MetricProviders {
  airQuality(lat: number, lng: number): Promise<AQIResult>
  /** The same air-quality reading for a reference city centre, for context */
  referenceAirQuality(lat: number, lng: number): Promise<{ aqi: number; name: string; source?: string } | null>
  amenities(lat: number, lng: number, radiusM: number): Promise<AmenityScores>
  safety(lat: number, lng: number): Promise<CrimeResult>
  sunlight(lat: number, lng: number): Promise<SunlightResult>
  noise(lat: number, lng: number): Promise<NoiseResult>
  community(lat: number, lng: number): Promise<DemographicsResult>
  nearestEssentials(lat: number, lng: number): Promise<NearestEssentials>
  transit(lat: number, lng: number): Promise<TransitCHResult>
  risks(lat: number, lng: number, opts: { radon?: boolean }): Promise<RisksResult>
}

const SWITZERLAND: MetricProviders = {
  airQuality: fetchAQI,
  referenceAirQuality: async (lat, lng) => {
    // The nearest major Swiss city centre
    const city = nearestArea(lat, lng)
    const result = await fetchAQI(city.lat, city.lng)
    return result.aqi === null ? null : { aqi: result.aqi, name: city.name, source: result.source }
  },
  amenities: fetchAmenityScores,
  safety: fetchCrimeScore,
  sunlight: fetchSunlight,
  noise: fetchNoiseEstimate,
  community: fetchCensus,
  nearestEssentials: fetchNearestEssentials,
  transit: fetchTransitCh,
  risks: fetchRisks,
}

// Filled in metric by metric (FBI, ACS, …) in later sessions
const UNITED_STATES: Partial<MetricProviders> = {}

export interface UsEnvironmentProviders {
  airQuality(lat: number, lng: number): Promise<UsAirQualityResult>
  weather(lat: number, lng: number): Promise<UsWeatherResult>
  noise(lat: number, lng: number): Promise<UsNoiseResult>
  sunlight(lat: number, lng: number): Promise<UsSunlightResult>
  risks(lat: number, lng: number): Promise<UsRisksResult>
}

const UNITED_STATES_ENVIRONMENT: UsEnvironmentProviders = {
  airQuality: fetchUsAirQuality, // AirNow + EPA AQS
  weather: fetchUsWeather, // NWS alerts + HeatRisk
  noise: fetchUsNoise, // BTS National Transportation Noise Map
  sunlight: fetchUsSunlight, // NLR solar resource
  risks: fetchUsRisks, // FEMA NFHL + National Risk Index (incl. wildfire), EPA FRS
}

export interface UsDailyLifeProviders {
  walkability(lat: number, lng: number): Promise<UsWalkabilityResult>
  transit(lat: number, lng: number): Promise<UsTransitResult>
  schools(lat: number, lng: number): Promise<UsSchoolsResult>
  foodAccess(lat: number, lng: number): Promise<UsFoodAccessResult>
  broadband(lat: number, lng: number): Promise<UsBroadbandResult>
  health(lat: number, lng: number): Promise<UsHealthResult>
}

const UNITED_STATES_DAILY_LIFE: UsDailyLifeProviders = {
  walkability: fetchUsWalkability, // EPA Smart Location Database
  transit: fetchUsTransit, // OpenStreetMap stops + Mobility Database feeds
  schools: fetchUsSchools, // NCES EDGE school locations
  foodAccess: fetchUsFoodAccess, // OpenStreetMap grocery + USDA Food Access Research Atlas
  broadband: fetchUsBroadband, // FCC National Broadband Map (county)
  health: fetchUsHealth, // CDC PLACES + CDC/ATSDR SVI
}

export interface UsCommunityProviders {
  community(lat: number, lng: number): Promise<UsCommunityResult>
  safety(lat: number, lng: number): Promise<UsSafetyResult>
  rent(lat: number, lng: number): Promise<UsRentResult>
}

const UNITED_STATES_COMMUNITY: UsCommunityProviders = {
  community: fetchUsCommunity, // Census ACS + Opportunity Atlas
  safety: fetchUsSafety, // FBI Crime Data Explorer (city/agency level)
  rent: fetchUsRent, // HUD Fair Market Rents (Small Area where published)
}

export function communityProvidersFor(country: CountryCode): UsCommunityProviders | null {
  return country === 'US' ? UNITED_STATES_COMMUNITY : null
}

/** The per-card US mobility and daily-life metrics; null for other countries */
export function dailyLifeProvidersFor(country: CountryCode): UsDailyLifeProviders | null {
  return country === 'US' ? UNITED_STATES_DAILY_LIFE : null
}

/** The per-card US environment and risk metrics; null for other countries */
export function environmentProvidersFor(country: CountryCode): UsEnvironmentProviders | null {
  return country === 'US' ? UNITED_STATES_ENVIRONMENT : null
}

const PROVIDERS: Record<CountryCode, Partial<MetricProviders>> = {
  CH: SWITZERLAND,
  US: UNITED_STATES,
}

const REQUIRED: Array<keyof MetricProviders> = [
  'airQuality', 'referenceAirQuality', 'amenities', 'safety', 'sunlight',
  'noise', 'community', 'nearestEssentials', 'transit', 'risks',
]

/** The complete provider set for a country, or null while any metric is missing */
export function providersFor(country: CountryCode): MetricProviders | null {
  const set = PROVIDERS[country]
  return REQUIRED.every(k => typeof set[k] === 'function') ? (set as MetricProviders) : null
}

/** Metrics that already have a provider for this country (for "coming soon" messaging) */
export function availableMetrics(country: CountryCode): Array<keyof MetricProviders | keyof UsEnvironmentProviders | keyof UsDailyLifeProviders | keyof UsCommunityProviders> {
  const perCard = { ...environmentProvidersFor(country), ...dailyLifeProvidersFor(country), ...communityProvidersFor(country) }
  const scored = REQUIRED.filter(k => typeof PROVIDERS[country][k] === 'function')
  return [...new Set([...scored, ...(Object.keys(perCard) as Array<keyof UsEnvironmentProviders | keyof UsDailyLifeProviders | keyof UsCommunityProviders>)])]
}
