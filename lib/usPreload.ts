// One set of requests for a US report. components/useUsResults.ts fills its
// cards from it; /start can begin it early (lib/reportPreload.ts).

import type { UsResults } from '@/components/useUsResults'
import { communityProvidersFor, dailyLifeProvidersFor, environmentProvidersFor } from './providers'
import { fetchUsDataCenters } from './usMetrics'

export type UsReportParts = { [K in keyof UsResults]: Promise<UsResults[K]> }

const TTL_MS = 5 * 60 * 1000
let held: { key: string; at: number; takenAt?: number; parts: UsReportParts } | null = null
const keyOf = (lat: number, lng: number) => `${lat},${lng}`

/** Null only if the US has no providers registered. The parts never reject (see lib/usMetrics.ts). */
export function fetchUsParts(lat: number, lng: number): UsReportParts | null {
  // Used once: searching the address again later asks the sources again. (The
  // short grace covers React mounting the results twice in development.)
  if (held && held.key === keyOf(lat, lng) && Date.now() - held.at < TTL_MS && (!held.takenAt || Date.now() - held.takenAt < 1000)) {
    held.takenAt ??= Date.now()
    return held.parts
  }
  const env = environmentProvidersFor('US')
  const daily = dailyLifeProvidersFor('US')
  const community = communityProvidersFor('US')
  if (!env || !daily || !community) return null
  return {
    air: env.airQuality(lat, lng),
    weather: env.weather(lat, lng),
    noise: env.noise(lat, lng),
    sunlight: env.sunlight(lat, lng),
    risks: env.risks(lat, lng),
    walk: daily.walkability(lat, lng),
    transit: daily.transit(lat, lng),
    schools: daily.schools(lat, lng),
    food: daily.foodAccess(lat, lng),
    broadband: daily.broadband(lat, lng),
    health: daily.health(lat, lng),
    community: community.community(lat, lng),
    safety: community.safety(lat, lng),
    rent: community.rent(lat, lng),
    dataCenters: fetchUsDataCenters(lat, lng),
  }
}

/** Start a US report now and keep it for the results page */
export function startUsReport(lat: number, lng: number): { done: Promise<void> } {
  const parts = fetchUsParts(lat, lng)
  if (!parts) return { done: Promise.resolve() }
  held = { key: keyOf(lat, lng), at: Date.now(), parts }
  return { done: Promise.all(Object.values(parts)).then(() => {}) }
}
