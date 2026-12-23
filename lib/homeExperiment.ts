// Which homepage this page load shows, and the two events only the homepage
// sends. Everything here lives in module memory: it lasts through client-side
// navigation and is gone on reload. Nothing goes to cookies or browser storage,
// so a returning visitor may get the other version (see homepage() in
// lib/flags.ts).

import { capture, setHomeVariant, type HomeStop, type HomeVariant } from './analytics'

/** Set by the first homepage view of this page load. Browser only: never written on the server. */
let shown: { variant: HomeVariant; overridden: boolean } | null = null
let viewSent = false
const stopsSent = new Set<HomeStop>()

/** The version this page load already showed, if any */
export function shownVariant(): HomeVariant | null {
  return shown?.variant ?? null
}

/**
 * The homepage is on screen. `overridden`: opened with ?home=, which keeps the
 * rest of this page load out of the experiment, later visits to "/" included.
 */
export function recordHomeView(variant: HomeVariant, overridden: boolean): void {
  shown = { variant, overridden: overridden || !!shown?.overridden }
  setHomeVariant(shown.overridden ? null : variant)
  if (shown.overridden || viewSent) return
  viewSent = true
  capture('home_viewed', { variant })
}

/** A section of the 3D page has been in view for a second */
export function recordHomeStop(stop: HomeStop): void {
  if (!shown || shown.overridden || stopsSent.has(stop)) return
  stopsSent.add(stop)
  capture('home_stop_reached', { stop })
}
