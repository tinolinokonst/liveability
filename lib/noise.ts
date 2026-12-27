import { NoiseResult } from './types'

const UNAVAILABLE: NoiseResult = { status: 'error', score: null, level: null, nearestRoad: null, available: false, message: 'Noise data temporarily unavailable' }

/** Never throws: a failed lookup comes back with status 'error' */
export async function fetchNoiseEstimate(lat: number, lng: number): Promise<NoiseResult> {
  const result = await loadNoise(lat, lng)
  return result === null || result === 'limited' ? UNAVAILABLE : result
}

/** For the card's "Try again", which says why it failed. null: no answer. */
export async function loadNoise(lat: number, lng: number): Promise<NoiseResult | 'limited' | null> {
  try {
    const res = await fetch(`/api/noise?lat=${lat}&lng=${lng}`)
    if (res.status === 429) return 'limited'
    return res.ok ? await res.json() : null
  } catch {
    return null
  }
}
