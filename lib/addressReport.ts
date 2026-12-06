// The Swiss-style address report for a resolved location: every metric from
// the location's country providers (lib/providers.ts), built into
// AddressMetrics. Shared by Address Search and the public shared report
// (/r/<id>), so both show exactly the same report.

import { AQIResult } from './airquality'
import { countryOf } from './country'
import { buildMetrics } from './metrics'
import { providersFor } from './providers'
import type { AddressMetrics, AmenityScores, CrimeResult, GeoLocation } from './types'

export interface AddressReport {
  metrics: AddressMetrics
  /** Kept for re-querying amenities when the radius changes */
  aqi: AQIResult
  amenity: AmenityScores
  crime: CrimeResult
}

/**
 * Null when the location's country has no full provider set yet (the US is
 * shown by components/UsResults.tsx instead). Throws what the providers throw,
 * including GuestLimitError.
 */
export async function fetchAddressReport(
  address: string,
  location: GeoLocation,
  radius: number,
  opts: { radon?: boolean } = {}
): Promise<AddressReport | null> {
  const providers = providersFor(countryOf(location))
  if (!providers) return null
  const { lat, lng } = location

  const [aqi, cityAqi, amenity, crime, sunlight, noise, census, nearest, transitCh, risks] = await Promise.all([
    providers.airQuality(lat, lng),
    providers.referenceAirQuality(lat, lng),
    providers.amenities(lat, lng, radius),
    providers.safety(lat, lng),
    providers.sunlight(lat, lng),
    providers.noise(lat, lng),
    providers.community(lat, lng),
    providers.nearestEssentials(lat, lng),
    providers.transit(lat, lng),
    providers.risks(lat, lng, { radon: opts.radon }),
  ])

  const base = buildMetrics(address, location, aqi, amenity, crime, sunlight, noise, census, nearest, transitCh, undefined, risks)
  const metrics = cityAqi != null ? { ...base, cityAqi: cityAqi.aqi, cityAqiName: cityAqi.name } : base
  return { metrics, aqi, amenity, crime }
}
