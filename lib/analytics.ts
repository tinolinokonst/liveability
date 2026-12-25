// Product analytics (PostHog, EU cloud) for UX research.
//
// Privacy rules this module enforces, matching the privacy and cookie policies:
// - Cookieless: persistence is in memory only — no cookies, no local or session
//   storage. Each page load starts a fresh anonymous ID until identify().
// - Signed-in users are identified by their Supabase user ID only, never email.
// - Events are a closed, typed list below; no property carries personal data.
//   Never add the address, search text, email or any household/income value.
// - Session replay masks every input, blocks the income field outright, and
//   masks the text of everything derived from income and every address shown
//   (search suggestions, result headings, saved and shared lists). Maps are
//   blocked entirely (REPLAY_BLOCK_SELECTOR). See SENSITIVE_* below.
//   Network bodies and query strings are dropped before a replay is sent.
// - Autocapture is off: it records clicked elements' text, which could
//   include budget figures. Only the events below are sent.
// - Do Not Track and Global Privacy Control are respected: with either on,
//   PostHog is never started (instrumentation-client.ts), so no request is made.
//   respect_dnt in the config covers the same two signals a second time.
// - Requests go to /ingest on our own domain, which next.config.ts rewrites to
//   PostHog's EU cloud. Tracker blocklists match *.posthog.com, and blocked
//   visitors sent neither events nor replays; the browser now only ever talks
//   to liveability.live. DNT/GPC above stay the opt-out.

import posthog from 'posthog-js'
import type { CapturedNetworkRequest, CaptureResult, PostHogConfig } from 'posthog-js'

type SignupFeatureName = 'save' | 'watch' | 'ai_match' | 'saved_tab' | 'rate_limit' | 'compare'

/** Set only if the visitor saw the homepage earlier in this page load, and not through ?home= */
interface HomeVariantProperty { home_variant?: HomeVariant }

/** The two homepages (HOMEPAGE_3D in lib/flags.ts) */
export type HomeVariant = '3d' | 'classic'

/** The 3D homepage's sections in page order; also their ids in components/home3d/HomePage3D.tsx */
export const HOME_STOPS = ['start', 'crumble', 'path', 'air', 'around', 'daily', 'risks', 'money', 'sources', 'home'] as const
export type HomeStop = (typeof HOME_STOPS)[number]

/** Every event and the only properties it may carry. */
export type OnboardingStep = 'address' | 'priorities' | 'household'

export interface AnalyticsEvents {
  /** Once per page load; not sent when ?home= chose the version */
  home_viewed: { variant: HomeVariant }
  /** 3D homepage: a section was in view for 1 second. Once per section per page load; not sent with ?home= */
  home_stop_reached: { stop: HomeStop }
  /** from_feature: the sign-up prompt that led here, if any */
  signup_completed: { from_feature: string | null }
  /**
   * Swiss: every metric has loaded. US: the address resolved and its cards are
   * loading. home_variant: added by capture(), see HomeVariantProperty
   */
  address_search_completed: { guest: boolean } & HomeVariantProperty
  landing_cta_clicked: { cta: 'header' | 'hero' | 'footer' } & HomeVariantProperty
  /** trigger: set for the Compare prompt only */
  signup_prompt_shown: { feature: SignupFeatureName; trigger?: 'compare' }
  signup_prompt_clicked: { feature: SignupFeatureName; button: 'signup' | 'login' }
  /** /start: a step came on screen. Never which address, priorities or household. */
  onboarding_step_viewed: { step: OnboardingStep }
  /** /start finished, by which route, and which questions were skipped */
  onboarding_completed: { route: 'address' | 'area'; skipped_priorities: boolean; skipped_household: boolean }
  auth_page_viewed: { mode: string; from_feature: string | null }
  /** First page after following the sign-up confirmation link */
  email_confirmed: undefined
  /** A guest hit a route's per-IP limit (or a daily guest cap) */
  guest_limit_hit: { route: string }
  search_validation_failed: undefined
  metric_opened: { metric: string }
  map_fullscreen_opened: undefined
  /** A report card was hovered or tapped and the report map moved to it */
  map_layer_focused: { cardId: string }
  /** A pill in the report's section nav was clicked */
  section_nav_clicked: { section: string }
  radius_changed: { radius: number }
  address_saved: undefined
  /** Share link created and handed to the share sheet or copied */
  report_shared: { country: 'CH' | 'US' }
  /** A /r/<id> shared report was opened */
  shared_report_viewed: { country: 'CH' | 'US' }
  /** The action a guest asked for before signing up was completed after sign-in */
  signup_completed_from_prompt: { feature: SignupFeatureName }
  comparison_viewed: { count: number }
  /** The Compare page (/compare) opened with this many saved addresses */
  compare_opened: { count: number }
  /** The older in-search comparison panel was shown (components/AddressCompare.tsx) */
  legacy_compare_used: { signedIn: boolean }
  ai_match_submitted: undefined
  ai_match_result_clicked: { rank: number }
  /** Fires when an income is first entered. Never carries the value. */
  budget_income_entered: undefined
}

/**
 * Replay masking. `ph-mask` (rrweb's maskTextClass) replaces the text of an
 * element and all its descendants with asterisks; `ph-no-capture` (blockClass)
 * drops the element from the recording entirely, leaving an empty box.
 * - SENSITIVE_TEXT: wrap anything that shows income or a figure derived from
 *   it (tax, contributions, what's left, AI Match answers that may quote them),
 *   and any address or place name the user searched, saved or shared.
 * - SENSITIVE_BLOCK: the income input itself, so not even its length is kept.
 */
export const SENSITIVE_TEXT = 'ph-mask'
export const SENSITIVE_BLOCK = 'ph-no-capture'

/**
 * Elements dropped from replays by selector (rrweb's blockSelector, which
 * posthog-js passes through from session_recording). Every Leaflet map: its
 * tiles, marker and circle would show where the address is even with the
 * heading masked. The map is replaced by an empty box of the same size.
 */
export const REPLAY_BLOCK_SELECTOR = '.leaflet-container'

const URL_PROPERTIES = ['$current_url', '$referrer', '$initial_referrer', '$initial_current_url', '$session_entry_url', '$session_entry_referrer']

/** Origin + path only: query strings can hold auth codes or search terms. */
function stripUrl(value: unknown): unknown {
  if (typeof value !== 'string' || !value.startsWith('http')) return value
  try {
    const u = new URL(value)
    return `${u.origin}${u.pathname}`
  } catch {
    return value
  }
}

function scrubUrls(props: Record<string, unknown> | undefined) {
  if (!props) return
  for (const key of URL_PROPERTIES) {
    if (key in props) props[key] = stripUrl(props[key])
  }
}

/**
 * A shared report's page title names its address ("Liveability report: …"),
 * and posthog-js copies document.title onto every $pageview. Replace it.
 */
function scrubTitle(props: Record<string, unknown> | undefined) {
  if (!props || typeof props.title !== 'string') return
  const path = typeof window === 'undefined' ? '' : window.location.pathname
  if (path.startsWith('/r/') || props.title.startsWith('Liveability report:')) props.title = 'Shared report'
}

function beforeSend(event: CaptureResult | null): CaptureResult | null {
  if (!event) return event
  scrubUrls(event.properties)
  scrubTitle(event.properties)
  scrubUrls(event.$set as Record<string, unknown> | undefined)
  scrubUrls(event.$set_once as Record<string, unknown> | undefined)
  return event
}

/** Replay network capture: keep timing and status, drop bodies, headers and queries. */
function maskNetworkRequest(req: CapturedNetworkRequest): CapturedNetworkRequest {
  return {
    ...req,
    name: String(stripUrl(req.name)),
    requestBody: undefined,
    responseBody: undefined,
    requestHeaders: undefined,
    responseHeaders: undefined,
  }
}

/** Do Not Track or Global Privacy Control is on (the same signals as posthog-js's respect_dnt) */
export function optedOut(): boolean {
  const nav = navigator as Navigator & { msDoNotTrack?: unknown; globalPrivacyControl?: unknown }
  const { doNotTrack } = window as Window & { doNotTrack?: unknown }
  return [nav.doNotTrack, nav.msDoNotTrack, doNotTrack, nav.globalPrivacyControl]
    .some(v => v === true || v === 'true' || v === 1 || v === '1' || v === 'yes')
}

export const POSTHOG_CONFIG: Partial<PostHogConfig> = {
  api_host: '/ingest',
  // Links from the SDK (toolbar, replay URLs) still point at PostHog's EU app
  ui_host: 'https://eu.posthog.com',
  defaults: '2026-08-30',
  persistence: 'memory',
  respect_dnt: true,
  person_profiles: 'identified_only',
  autocapture: false,
  capture_pageview: 'history_change',
  capture_exceptions: false,
  capture_dead_clicks: false,
  disable_surveys: true,
  mask_all_text: true,
  mask_all_element_attributes: true,
  mask_personal_data_properties: true,
  before_send: beforeSend,
  session_recording: {
    maskAllInputs: true,
    // Belt and braces: even if an input escaped maskAllInputs, its value is
    // replaced. maskAllInputs set here overrides the project setting.
    maskInputFn: text => '*'.repeat(text.length),
    maskTextClass: SENSITIVE_TEXT,
    blockClass: SENSITIVE_BLOCK,
    blockSelector: REPLAY_BLOCK_SELECTOR,
    recordHeaders: false,
    recordBody: false,
    maskCapturedNetworkRequestFn: maskNetworkRequest,
  },
}

// In memory only, like everything else here: a reload starts without it
let homeVariant: HomeVariant | null = null

/** Called by lib/homeExperiment.ts; null keeps the variant off later events */
export function setHomeVariant(variant: HomeVariant | null): void {
  homeVariant = variant
}

/** Events that say which homepage led to them. Added here so that no call site can miss it. */
const HOME_VARIANT_EVENTS: ReadonlySet<keyof AnalyticsEvents> = new Set(['landing_cta_clicked', 'address_search_completed'])

/** Send one of the events above. A no-op until PostHog is initialised (no key, DNT, server). */
export function capture<E extends keyof AnalyticsEvents>(
  event: E,
  ...props: AnalyticsEvents[E] extends undefined ? [] : [AnalyticsEvents[E]]
): void {
  if (typeof window === 'undefined' || !posthog.__loaded) return
  const variant = homeVariant && HOME_VARIANT_EVENTS.has(event) ? { home_variant: homeVariant } : undefined
  posthog.capture(event, variant ? { ...props[0], ...variant } : props[0])
}

/** Tie later events to a signed-in user — Supabase user ID only, no traits. */
export function identifyUser(userId: string): void {
  if (!posthog.__loaded || posthog.get_distinct_id() === userId) return
  posthog.identify(userId)
}

export function resetUser(): void {
  if (posthog.__loaded) posthog.reset()
}
