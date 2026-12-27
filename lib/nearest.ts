import { NearestEssentials } from './types'

/** The lookup failed: nothing is known about what is nearby */
export const NEAREST_UNAVAILABLE: NearestEssentials = {
  status: 'error',
  trainStation: null, busStop: null, grocery: null, hospital: null,
  pharmacy: null, school: null, library: null, park: null, bank: null,
  dining: null, worship: null, parking: null,
  searchRadiusKm: 5,
}

/** Never throws: a failed lookup comes back with status 'error' */
export async function fetchNearestEssentials(lat: number, lng: number): Promise<NearestEssentials> {
  const result = await loadNearestEssentials(lat, lng)
  return result === null || result === 'limited' ? NEAREST_UNAVAILABLE : result
}

/** For the card's "Try again", which says why it failed. null: no answer. */
export async function loadNearestEssentials(lat: number, lng: number): Promise<NearestEssentials | 'limited' | null> {
  try {
    const res = await fetch(`/api/nearest?lat=${lat}&lng=${lng}`)
    if (res.status === 429) return 'limited'
    if (!res.ok) return null
    const data: NearestEssentials = await res.json()
    return data.status === 'ok' ? data : null
  } catch {
    return null
  }
}
