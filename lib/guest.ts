// Guest access, client side: the friendly limit error, links to /auth that
// come back to the same place, and the one action a guest asked for before
// signing up (completed once after sign-in, then cleared).
//
// The pending action lives in localStorage, not sessionStorage: a
// confirmation email usually opens in a new tab, where sessionStorage is
// empty. It holds only what's needed to redo the action (an address or area
// name, never results or income), expires after a day, and is removed as soon
// as it is completed. Every access is wrapped: blocked storage just means the
// action isn't resumed.

import type { GeoLocation } from './types'

export const GUEST_LIMIT_MESSAGE = "You've hit the guest limit. Create a free account to keep searching."
export const GUEST_LIMIT_HEADER = 'X-Guest-Limit'

export class GuestLimitError extends Error {
  constructor() { super(GUEST_LIMIT_MESSAGE) }
}

export function isGuestLimitResponse(res: Response): boolean {
  return res.status === 429 && res.headers.get(GUEST_LIMIT_HEADER) === '1'
}

export type SignupFeature = 'save' | 'watch' | 'ai_match' | 'saved_tab' | 'rate_limit' | 'compare'

export type PendingAction =
  | { action: 'save'; country: 'CH' | 'US'; address: string }
  | { action: 'watch'; address: string }
  | { action: 'save-area'; name: string }
  | { action: 'save-us-area'; label: string; state: string; location: GeoLocation }
  | { action: 'compare'; ids: string[] }

const PENDING_KEY = 'liveability:pending-action'
const PENDING_TTL_MS = 24 * 60 * 60 * 1000

export function setPendingAction(a: PendingAction): void {
  try { localStorage.setItem(PENDING_KEY, JSON.stringify({ ...a, at: Date.now() })) } catch { /* storage blocked */ }
}

export function getPendingAction(): PendingAction | null {
  try {
    const raw = localStorage.getItem(PENDING_KEY)
    if (!raw) return null
    const v = JSON.parse(raw) as PendingAction & { at?: number }
    if (!v.at || Date.now() - v.at > PENDING_TTL_MS) { clearPendingAction(); return null }
    return v
  } catch {
    return null
  }
}

export function clearPendingAction(): void {
  try { localStorage.removeItem(PENDING_KEY) } catch { /* storage blocked */ }
}

/**
 * The dashboard URL that brings a guest back to what they were looking at:
 * the tab, plus the address (and radius) or area, and what they said matters
 * most (lib/priorities.ts). Read on load by
 * app/dashboard/page.tsx.
 */
export function dashboardPath(params: { tab?: string; address?: string; radius?: number; area?: string; areaCountry?: 'CH' | 'US'; first?: readonly string[] }): string {
  const q = new URLSearchParams()
  if (params.tab) q.set('tab', params.tab)
  if (params.address) q.set('address', params.address)
  if (params.radius && params.radius !== 800) q.set('radius', String(params.radius))
  if (params.area) q.set('area', params.area)
  if (params.areaCountry) q.set('areas', params.areaCountry)
  if (params.first?.length) q.set('first', params.first.join(','))
  const s = q.toString()
  return `/dashboard${s ? `?${s}` : ''}`
}

/** /auth, in sign-up or log-in mode, returning to `next` afterwards */
export function authHref(mode: 'signup' | 'login', next: string, feature?: SignupFeature): string {
  const q = new URLSearchParams()
  if (mode === 'signup') q.set('mode', 'signup')
  q.set('next', next)
  if (feature) q.set('from', feature)
  return `/auth?${q}`
}

/** `path` with one more query parameter */
export function withParam(path: string, key: string, value: string): string {
  const u = new URL(path, 'https://x.invalid')
  u.searchParams.set(key, value)
  return u.pathname + u.search
}
