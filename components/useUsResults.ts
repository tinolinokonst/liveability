"use client"

import { useCallback, useEffect, useRef, useState } from 'react'
import { fetchUsParts } from '@/lib/usPreload'
import { hasFailedPiece, mergeUsPart, refetchUsPart, rememberUsReport } from '@/lib/usReport'
import type { RetryOutcome } from './RetrySource'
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
 * set of requests feeds all the cards and the Liveability Score. `reload`
 * asks one source again, for a card's "Try again".
 */
export function useUsResults(location: GeoLocation): { data: Partial<UsResults>; reload: (key: string) => Promise<RetryOutcome> } {
  const [data, setData] = useState<Partial<UsResults>>({})
  const { lat, lng } = location
  const shown = useRef('')

  useEffect(() => {
    const parts = fetchUsParts(lat, lng)
    if (!parts) return
    let cancelled = false
    shown.current = `${lat},${lng}`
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

  const reload = useCallback(async (source: string): Promise<RetryOutcome> => {
    const key = source as keyof UsResults
    const value = await refetchUsPart(key, lat, lng)
    if (value === 'limited') return 'limited'
    if (!value) return 'failed'
    // Another address may have been opened while this one was loading
    if (shown.current === `${lat},${lng}`) setData(prev => ({ ...prev, [key]: mergeUsPart(key, prev[key], value) }))
    // Some parts answer in halves; a card that still has none says so
    return hasFailedPiece(value) ? 'failed' : 'ok'
  }, [lat, lng])

  return { data, reload }
}
