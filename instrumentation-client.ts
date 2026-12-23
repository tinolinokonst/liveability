// Runs in the browser before the app becomes interactive (Next.js
// instrumentation-client convention). Starts PostHog; see lib/analytics.ts for
// the privacy configuration.
import posthog from 'posthog-js'
// Bundle the session-replay recorder instead of letting the SDK fetch it from
// PostHog's CDN at runtime, so no remote script runs on our pages.
import 'posthog-js/dist/posthog-recorder'
import { optedOut, POSTHOG_CONFIG } from '@/lib/analytics'

const key = process.env.NEXT_PUBLIC_POSTHOG_KEY

// Not started at all with Do Not Track or Global Privacy Control on: respect_dnt
// stops events and replays, but the SDK would still send its start-up requests
if (key && !optedOut()) {
  try {
    // api_host and ui_host are in POSTHOG_CONFIG: requests go through our own
    // /ingest proxy (next.config.ts), never straight to PostHog
    posthog.init(key, POSTHOG_CONFIG)
  } catch (err) {
    // Analytics must never break the app
    console.error('[analytics] PostHog init failed', err)
  }
}
