import { SunlightResult } from './types'

const UNAVAILABLE: SunlightResult = { status: 'error', score: null, hoursPerYear: null, available: false, message: 'Solar data is temporarily unavailable' }

/** Never throws: a failed lookup comes back with status 'error' */
export async function fetchSunlight(lat: number, lng: number): Promise<SunlightResult> {
  const result = await loadSunlight(lat, lng)
  return result === null || result === 'limited' ? UNAVAILABLE : result
}

/** For the card's "Try again", which says why it failed. null: no answer. */
export async function loadSunlight(lat: number, lng: number): Promise<SunlightResult | 'limited' | null> {
  try {
    const res = await fetch(`/api/sunlight?lat=${lat}&lng=${lng}`)
    if (res.status === 429) return 'limited'
    return res.ok ? await res.json() : null
  } catch {
    return null
  }
}
