import { TransitCHResult } from './types'

const UNAVAILABLE: TransitCHResult = {
  available: false,
  score: null,
  stationCount: 0,
  nearest: null,
  stations: [],
  message: 'Swiss public transport data temporarily unavailable',
}

/** Never throws: a failed lookup comes back with available: false */
export async function fetchTransitCh(lat: number, lng: number): Promise<TransitCHResult> {
  const result = await loadTransitCh(lat, lng)
  return result === null || result === 'limited' ? UNAVAILABLE : result
}

/** For the card's "Try again", which says why it failed. null: no answer. */
export async function loadTransitCh(lat: number, lng: number): Promise<TransitCHResult | 'limited' | null> {
  try {
    const res = await fetch(`/api/transit-ch?lat=${lat}&lng=${lng}`)
    if (res.status === 429) return 'limited'
    if (!res.ok) return null
    const data: TransitCHResult = await res.json()
    return data.available ? data : null
  } catch {
    return null
  }
}

/** "3", or "10+" where the source lists no more than the 10 nearest */
export function stationCountLabel(t: TransitCHResult): string {
  return `${t.stationCount}${t.stationCountIsMinimum ? '+' : ''}`
}

export function formatDepartureTime(iso: string): string {
  const t = Date.parse(iso)
  if (!Number.isFinite(t)) return '—'
  return new Date(t).toLocaleTimeString('de-CH', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Zurich',
  })
}

export function formatStationDistance(distanceM: number): string {
  return distanceM >= 1000 ? `${Math.round(distanceM / 100) / 10}km` : `${distanceM}m`
}
