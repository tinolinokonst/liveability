"use client"

import { useEffect, useState } from 'react'
import { fetchUsParts } from '@/lib/usPreload'
import { rememberUsReport } from '@/lib/usReport'
import type { UsDataCentersResult } from '@/lib/dataCenters'
import type {
  GeoLocation,
  UsAirQualityResult,
  UsBroadbandResult,
  UsCommunityResult,
  UsFoodAccessResult,
  UsHealthResult,
  UsNoiseResult,
  UsRentResult,
  UsRisksResult,
  UsSafetyResult,
  UsSchoolsResult,
  UsSunlightResult,
  UsTransitResult,
  UsWalkabilityResult,
  UsWeatherResult,
} from '@/lib/types'

export interface UsResults {
  air: UsAirQualityResult
  weather: UsWeatherResult
  noise: UsNoiseResult
  sunlight: UsSunlightResult
  risks: UsRisksResult
  walk: UsWalkabilityResult
  transit: UsTransitResult
  schools: UsSchoolsResult
  food: UsFoodAccessResult
  broadband: UsBroadbandResult
  health: UsHealthResult
  community: UsCommunityResult
  safety: UsSafetyResult
  rent: UsRentResult
  dataCenters: UsDataCentersResult
}

/**
 * Every US metric for a location, filled in as each source answers (the
 * fetchers never reject: a failed source arrives as an 'error' result). One
 * set of requests feeds all the cards and the Liveability Score.
 */
export function useUsResults(location: GeoLocation): Partial<UsResults> {
  const [data, setData] = useState<Partial<UsResults>>({})
  const { lat, lng } = location

  useEffect(() => {
    const parts = fetchUsParts(lat, lng)
    if (!parts) return
    let cancelled = false
    setData({})
    const put = <K extends keyof UsResults>(key: K) => (value: UsResults[K]) => {
      if (!cancelled) setData(prev => ({ ...prev, [key]: value }))
    }
    const fill = <K extends keyof UsResults>(key: K) => parts[key].then(put(key))
    for (const key of Object.keys(parts) as (keyof UsResults)[]) fill(key)
    return () => { cancelled = true }
  }, [lat, lng])

  // Kept so saving this address can store the report (lib/usReport.ts)
  useEffect(() => { rememberUsReport(lat, lng, data) }, [lat, lng, data])

  return data
}
