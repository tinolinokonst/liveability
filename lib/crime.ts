import { CrimeResult } from './types'

/** Never throws: a failed lookup comes back with status 'error' and no score */
export async function fetchCrimeScore(lat: number, lng: number): Promise<CrimeResult> {
  const result = await loadCrimeScore(lat, lng)
  return result === null || result === 'limited'
    ? { status: 'error', incidentCount: 0, topIncidentTypes: [], safetyScore: null }
    : result
}

/** For the card's "Try again", which says why it failed. null: no answer. */
export async function loadCrimeScore(lat: number, lng: number): Promise<CrimeResult | 'limited' | null> {
  try {
    const res = await fetch(`/api/crime?lat=${lat}&lng=${lng}`)
    if (res.status === 429) return 'limited'
    if (!res.ok) return null
    const data: CrimeResult = await res.json()
    return data.status === 'ok' || data.status === 'no_data' ? data : null
  } catch {
    return null
  }
}
