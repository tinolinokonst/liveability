"use client"

// What the visitor said matters most (/start, step 2): up to three, in order.
// They come first in every address report, and weight the Swiss area ranking.
//
// Held in memory for this page load only. To survive signing up (a full page
// load, often in a new tab) they travel in the return link's query string
// (lib/guest.ts dashboardPath), so nothing new is written to the browser and
// the privacy and cookie policies stay true. Never sent to analytics.

import { useSyncExternalStore } from 'react'
import type { WeightConfig } from './types'

export const PRIORITY_KEYS = ['quiet', 'air', 'sun', 'transit', 'walk', 'grocery', 'school', 'safety', 'hazards', 'cost', 'green', 'healthcare'] as const
export type Priority = (typeof PRIORITY_KEYS)[number]
export const MAX_PRIORITIES = 3

/** Not measured at US addresses (yet), so not offered for one */
export const SWISS_ONLY: readonly Priority[] = ['green', 'healthcare']

/** The report cards each one brings to the top (MapCard ids in AddressResults and UsResults) */
export const PRIORITY_CARDS: Record<Priority, readonly string[]> = {
  quiet: ['noise'],
  air: ['aqi', 'usAqi'],
  sun: ['sunlight'],
  transit: ['transit'],
  walk: ['walkability'],
  grocery: ['grocery', 'food'],
  school: ['school'],
  safety: ['safety'],
  hazards: ['hazards', 'flood'],
  cost: ['budget'],
  green: ['green'],
  healthcare: ['healthcare'],
}

const NONE: readonly Priority[] = []
let current: readonly Priority[] = NONE
const listeners = new Set<() => void>()

export function setPriorities(next: readonly Priority[]): void {
  current = next.length ? next.slice(0, MAX_PRIORITIES) : NONE
  listeners.forEach(l => l())
}

export function getPriorities(): readonly Priority[] {
  return current
}

function subscribe(l: () => void) {
  listeners.add(l)
  return () => { listeners.delete(l) }
}

export function usePriorities(): readonly Priority[] {
  return useSyncExternalStore(subscribe, getPriorities, () => NONE)
}

/** "transit,quiet" from a return link; anything unknown is dropped */
export function parsePriorities(raw: string | null): Priority[] {
  if (!raw) return []
  const known = raw.split(',').filter((k): k is Priority => (PRIORITY_KEYS as readonly string[]).includes(k))
  return [...new Set(known)].slice(0, MAX_PRIORITIES)
}

// ─── Swiss area ranking ──────────────────────────────────────────────────────

const AREA_WEIGHT: Partial<Record<Priority, keyof WeightConfig>> = {
  walk: 'walkability',
  air: 'air',
  green: 'green',
  grocery: 'grocery',
  transit: 'transit',
  safety: 'safety',
}

/** Area sliders for these priorities: they share 75 points, the rest 25. Null if none is a slider. */
export function areaWeights(priorities: readonly Priority[], base: WeightConfig): WeightConfig | null {
  const picked = priorities.map(p => AREA_WEIGHT[p]).filter((k): k is keyof WeightConfig => !!k)
  if (!picked.length) return null
  const keys = Object.keys(base) as (keyof WeightConfig)[]
  const rest = keys.length - picked.length
  return Object.fromEntries(keys.map(k => [k, Math.round(picked.includes(k) ? 75 / picked.length : 25 / rest)])) as unknown as WeightConfig
}
