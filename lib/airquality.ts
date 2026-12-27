import type { MetricStatus } from './types'

export interface AQIResult {
  status: MetricStatus
  /** Null unless status is 'ok' */
  aqi: number | null
  category: string | null
  score: number | null
  source?: string
}

const none = (status: MetricStatus): AQIResult => ({ status, aqi: null, category: null, score: null })

/** Never throws: a failed lookup comes back with status 'error' */
export async function fetchAQI(lat: number, lng: number): Promise<AQIResult> {
  const result = await loadAQI(lat, lng)
  return result === null || result === 'limited' ? none('error') : result
}

/** For the card's "Try again", which says why it failed. null: no answer. */
export async function loadAQI(lat: number, lng: number): Promise<AQIResult | 'limited' | null> {
  try {
    const res = await fetch(`/api/airquality?lat=${lat}&lng=${lng}`)
    if (res.status === 429) return 'limited'
    if (!res.ok) return null
    // The index, category and score are computed in app/api/airquality
    const data = await res.json()
    if (data.status === 'no_data') return none('no_data')
    if (typeof data.aqi !== 'number' || typeof data.category !== 'string' || typeof data.score !== 'number') return null
    return { status: 'ok', aqi: data.aqi, category: data.category, score: data.score, source: data.source }
  } catch {
    return null
  }
}
