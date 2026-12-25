import type { HomeVariant } from './analytics'

// Server-side feature flags. Read from env at request time, so flipping one in
// Vercel takes effect on the next deployment without a code change. Client
// components get them through <FeatureFlagsProvider> (app/layout.tsx).

/**
 * US coverage (Session 1: geocoding + FIPS only, no US metrics yet). Off:
 * Swiss-only autocomplete, geocoding and copy, exactly as before. On: US
 * addresses resolve too, and the copy claims US coverage.
 */
export function usEnabled(): boolean {
  return process.env.US_ENABLED === 'true'
}

/** FOPH radon map. Off until FOPH has seen the screenshots (lib/radon.ts). */
export function radonEnabled(): boolean {
  return process.env.RADON_ENABLED === 'true'
}

/**
 * FracTracker Alliance's U.S. Data Centers Tracker (approved and proposed
 * projects). Off until FracTracker confirms our use fits its Terms of Service:
 * the data has no open licence, the tracker pages say non-commercial use only,
 * and the ToS grants a revocable licence conditioned on supporting its mission.
 * Off: the import skips FracTracker, the API serves PNNL (OpenStreetMap)
 * operating facilities only, and the card reads "Operating data centers
 * nearby". On: operating, approved and proposed projects from both trackers.
 */
export function fracTrackerEnabled(): boolean {
  return process.env.ENABLE_FRACTRACKER === 'true'
}

/**
 * ONBOARDING, where the homepage's "Get started" buttons go. on: /start, the
 * three-step introduction. Anything else: straight to the search (/dashboard).
 * /start itself is always reachable, so it can be checked while this is off.
 */
export function onboardingEnabled(): boolean {
  return process.env.ONBOARDING === 'on'
}

export type HomepageMode = 'off' | 'ab' | 'on'

/**
 * HOMEPAGE_3D, which homepage "/" shows. on: the 3D scroll page
 * (components/home3d). ab: either one, at random. off, unset or anything else:
 * the classic page (components/HomePage.tsx).
 */
export function homepageMode(): HomepageMode {
  const mode = process.env.HOMEPAGE_3D
  return mode === 'on' || mode === 'ab' ? mode : 'off'
}

/**
 * The homepage version for one request. `preview` is the ?home= query value:
 * "3d" or "classic" overrides the flag in every mode, so either page can be
 * checked at any time, and keeps the visit out of the experiment's events.
 *
 * In 'ab' every call picks 50/50. lib/homeExperiment.ts keeps the first pick
 * for the rest of the page load, in memory only. It is deliberately not stored
 * (no cookies or browser storage), so a returning visitor may see the other
 * version. We accept that: it blurs the comparison a little and tracks no one.
 */
export function homepage(preview?: string | string[]): { variant: HomeVariant; overridden: boolean } {
  if (preview === '3d' || preview === 'classic') return { variant: preview, overridden: true }
  const mode = homepageMode()
  const is3d = mode === 'ab' ? Math.random() < 0.5 : mode === 'on'
  return { variant: is3d ? '3d' : 'classic', overridden: false }
}
