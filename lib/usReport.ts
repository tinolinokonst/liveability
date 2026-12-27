// A US report as one object: fetched live from the same /api/us/* endpoints
// the report cards use, kept for the session, and snapshotted when a US
// address is saved (so Compare can show it without fetching again).
//
// Unlike the card fetchers in lib/usMetrics.ts, a fetch here tells a rate
// limit (HTTP 429) apart from other failures, so Compare can say "Try again
// shortly" for that one cell and keep the rest.

import type { UsResults } from '@/components/useUsResults'

export type UsReportKey = keyof UsResults

/** Route under /api/us/ for each part of the report */
export const US_REPORT_ROUTES: Record<UsReportKey, string> = {
  air: 'airquality',
  weather: 'weather',
  noise: 'noise',
  sunlight: 'sunlight',
  risks: 'risks',
  walk: 'walkability',
  transit: 'transit',
  schools: 'schools',
  food: 'food',
  broadband: 'broadband',
  health: 'health',
  community: 'community',
  safety: 'safety',
  rent: 'rent',
  dataCenters: 'datacenters',
}

export const ALL_US_REPORT_KEYS = Object.keys(US_REPORT_ROUTES) as UsReportKey[]

/** A report saved with a US address: every part, and when it was fetched */
export interface UsReportSnapshot {
  data: UsResults
  fetchedAt: string
}

export interface UsLiveReport {
  data: Partial<UsResults>
  /** Parts that hit a rate limit (or came back as a temporary error): worth retrying */
  limited: UsReportKey[]
  /** Parts the server won't give (e.g. 404 while US coverage is off): no data, not retried */
  unavailable: UsReportKey[]
}

export class RateLimited extends Error {}
class Unavailable extends Error {}

/** Temporary failures: the sources mark them 'error' (upstream down or quota spent; never cached) */
function isTemporaryError(key: UsReportKey, value: unknown): boolean {
  const v = value as Record<string, unknown>
  switch (key) {
    case 'weather': return v.alertsStatus === 'error' && v.heatStatus === 'error'
    case 'food': return v.groceryStatus === 'error' && v.usdaStatus === 'error'
    case 'health': return v.placesStatus === 'error' && v.sviStatus === 'error'
    case 'risks': {
      const r = value as UsResults['risks']
      return [r.flood, r.nri, r.wildfire, r.epa].every(p => p.status === 'error')
    }
    default: return v.status === 'error'
  }
}

async function fetchPart<K extends UsReportKey>(key: K, lat: number, lng: number): Promise<UsResults[K]> {
  const res = await fetch(`/api/us/${US_REPORT_ROUTES[key]}?lat=${lat}&lng=${lng}`)
  if (res.status === 429 || res.status >= 500) throw new RateLimited()
  if (!res.ok) throw new Unavailable(`${key} ${res.status}`)
  const value = (await res.json()) as UsResults[K]
  if (isTemporaryError(key, value)) throw new RateLimited()
  return value
}

/** One part again, for a card's "Try again". null: the source still has no answer. */
export async function refetchUsPart<K extends UsReportKey>(key: K, lat: number, lng: number): Promise<UsResults[K] | 'limited' | null> {
  try {
    const res = await fetch(`/api/us/${US_REPORT_ROUTES[key]}?lat=${lat}&lng=${lng}`)
    if (res.status === 429) return 'limited'
    if (!res.ok) return null
    const value = (await res.json()) as UsResults[K]
    return isTemporaryError(key, value) ? null : value
  } catch {
    return null
  }
}

/** True while any half of a part (e.g. one of the four risk cards) is an 'error' */
export function hasFailedPiece(value: object): boolean {
  return Object.values(value).some(v => v === 'error' || (typeof v === 'object' && v !== null && (v as { status?: unknown }).status === 'error'))
}

/**
 * A retried part over the one on screen. The four risk cards share a request,
 * so an answer that arrived the first time isn't lost if it fails the second.
 */
export function mergeUsPart<K extends UsReportKey>(key: K, before: UsResults[K] | undefined, after: UsResults[K]): UsResults[K] {
  if (key !== 'risks' || !before) return after
  const old = before as UsResults['risks'], now = after as UsResults['risks']
  const keep = <T extends { status: string }>(o: T, n: T) => (n.status === 'error' ? o : n)
  return {
    flood: keep(old.flood, now.flood),
    nri: keep(old.nri, now.nri),
    wildfire: keep(old.wildfire, now.wildfire),
    epa: keep(old.epa, now.epa),
  } as UsResults[K]
}

// ─── session cache ───────────────────────────────────────────────────────────
// In memory only (gone on reload). Parts that failed aren't kept, so opening
// Compare again retries just those.

const sessionParts = new Map<string, Partial<UsResults>>()
const coordKey = (lat: number, lng: number) => `${lat.toFixed(5)},${lng.toFixed(5)}`

/**
 * The given parts of a US report, from the session cache where possible, live
 * otherwise. onPart is called as each part arrives. fresh skips the cache.
 */
export async function fetchUsReport(
  lat: number,
  lng: number,
  keys: UsReportKey[],
  opts: { fresh?: boolean; onPart?: (report: UsLiveReport) => void } = {}
): Promise<UsLiveReport> {
  const ck = coordKey(lat, lng)
  const cached = opts.fresh ? {} : sessionParts.get(ck) ?? {}
  const data: Partial<UsResults> = {}
  for (const k of keys) if (cached[k] !== undefined) (data as Record<string, unknown>)[k] = cached[k]
  const limited: UsReportKey[] = []
  const unavailable: UsReportKey[] = []
  const emit = () => opts.onPart?.({ data: { ...data }, limited: [...limited], unavailable: [...unavailable] })
  emit()

  await Promise.all(keys.filter(k => data[k] === undefined).map(async k => {
    try {
      const value = await fetchPart(k, lat, lng)
      ;(data as Record<string, unknown>)[k] = value
      sessionParts.set(ck, { ...sessionParts.get(ck), [k]: value })
    } catch (err) {
      // A 429, a temporary source error, or a network failure: worth retrying later
      if (err instanceof Unavailable) unavailable.push(k)
      else limited.push(k)
    }
    emit()
  }))

  return { data, limited, unavailable }
}

/** Runs at most `limit` jobs at a time, in the order they were queued */
export function createQueue(limit: number) {
  let running = 0
  const waiting: Array<() => void> = []
  const next = () => {
    if (running >= limit || !waiting.length) return
    running++
    waiting.shift()!()
  }
  return function enqueue<T>(job: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      waiting.push(() => {
        job().then(resolve, reject).finally(() => { running--; next() })
      })
      next()
    })
  }
}

// ─── snapshot on save ────────────────────────────────────────────────────────
// useUsResults reports each complete report it shows; saving a US address
// then stores it (lib/savedAddresses.ts saveUsArea) at no extra cost.

const recent = new Map<string, UsReportSnapshot>()

export function rememberUsReport(lat: number, lng: number, data: Partial<UsResults>): void {
  if (!ALL_US_REPORT_KEYS.every(k => data[k] !== undefined)) return
  const ck = coordKey(lat, lng)
  if (recent.get(ck)?.data === data) return
  recent.set(ck, { data: data as UsResults, fetchedAt: new Date().toISOString() })
  if (recent.size > 20) recent.delete(recent.keys().next().value!)
}

/** The complete report last shown for this point in this session, if any */
export function recentUsReport(lat: number, lng: number): UsReportSnapshot | undefined {
  return recent.get(coordKey(lat, lng))
}
