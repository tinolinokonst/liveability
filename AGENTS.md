<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

# Liveability

Liveability (liveability.live) helps people check an address in Switzerland or the US before they move or sign a lease: noise, air, safety, hazards, transit, schools, cost and more, from official sources. It is free, and an account is only needed to save, compare, watch for construction or use AI Match. Its whole pitch is "verified, not guesswork", so a wrong or unsourced number is the worst bug this product can have.

Stack: Next.js App Router (`proxy.ts`, not `middleware.ts`), TypeScript, Tailwind v3, Supabase, Vercel, PostHog, Leaflet.

## Data honesty

- Never invent, estimate or hard-code a number and present it as data. If a source has no value, say "No data"; never fall back to the nearest or a typical value without labelling it.
- Every figure names its source and what it describes: the address, the commune or census tract, the city, or the canton.
- Keep these apart in the UI: no data here, not published for this canton, temporarily unavailable, still loading.
- `lib/neighborhoods.ts` (Swiss area scores and rents) is hand-entered estimates, and AI Match uses it for Switzerland. Never describe it as official or verified data.
- Site copy may only claim what the code does. If you change what a metric does, update the copy that describes it.
- Check that a sentence built from a score can't say the opposite: a low noise score means it is loud.

## Working rules

- Ask before deleting or overwriting a file. Edit in place; never recreate a layout, provider or config file from scratch.
- Diagnose first: find the root cause and confirm it with real data before patching.
- Say so when a request has a problem, and recommend an option. Keep reports short.
- Never say something is deployed until you have checked it. A push is not a deployment.
- If you need something from the owner (Vercel, Supabase, Google Cloud, a licence), list it at the end as exact steps.
- Migrations go in `supabase/migrations/` as `YYYY-MM-DD_name.sql`, with RLS on. They are run by hand in the Supabase SQL editor: say which file to run, and whether before or after deploying.

## Architecture

- The browser calls our own `/api/*` routes, never a data provider. Exceptions are Google Maps and Places, Supabase, and map tiles. `lib/csp.ts` lists every allowed origin; don't loosen it.
- Secrets are server-side only and never get a `NEXT_PUBLIC_` prefix. A new variable goes in `.env.example`, name only.
- Every API route starts with a guard from `lib/apiGuard.ts` (`guardRequestOrGuest` for metrics, `usRouteGuard` for `/api/us/*`). A provider's own fair-use limit goes through `consumeSharedQuota`. Never raise a limit to make an error go away.
- Swiss metrics: `lib/providers.ts` → `lib/addressReport.ts` → `components/AddressResults.tsx`. US metrics: `lib/usMetrics.ts` → `lib/usPreload.ts` → `components/UsResults.tsx`. Both use `components/report/`.
- The same report is shown in Address Search, shared links (`/r/[id]`) and saved addresses. Compare reads stored reports, which may predate a metric: show "Not in saved report", not "No data".
- Server feature flags live in `lib/flags.ts` and reach client components through `components/FeatureFlags.tsx`. A changed Vercel variable needs a redeploy.
- With `US_ENABLED` off, no US claim or US agency may appear anywhere.
- `HOMEPAGE_3D=ab` is an A/B test. While it runs, don't change one homepage without the other. Preview with `?home=3d` and `?home=classic`.

## Privacy

- Never send an address, search text, email, priorities, or any income or household value to PostHog, in an event or a session replay. Mask them with the `SENSITIVE_*` classes. Events are the closed, typed list in `lib/analytics.ts`.
- No new cookies, local storage or session storage without checking `app/privacy` and `app/cookie-policy`. Don't edit legal pages unasked: propose the exact wording.

## UI

- Dark theme: page `#0f0f0f`, cards `#1a1a1a`, borders `#2a2a2a`, muted text `#a0a0a0`, accent `#f97316`. Ratings: Good `#22c55e`, Fair `#f59e0b`, Poor `#ef4444`.
- New text needs 4.5:1 contrast. White on the accent is only 2.8:1; `#0f0f0f` on it is 6.8:1.
- `#ef4444` is for fills only (bars, dots, map markers, borders). Red text, "Poor" and errors included, is `#f87171`. Use the names in `lib/colors.ts`, and `textColor()` when a rating colour is used as text.
- Reuse `components/motion` for transitions, and respect `prefers-reduced-motion`.
- Check every UI change at 375, 768 and 1440px wide, with a Swiss address (Bahnhofstrasse 1, Zürich) and a US one (350 5th Ave, New York).
- Copy is plain and short, in sentence case, with no invented statistics.

## Shipping

Work on `main` and commit there, unless told otherwise. Always finish by pushing: unpushed work is lost. Use the `ship-check` skill to ship, and the `add-metric` skill for a new metric or data source.

There are no automated tests. `npx eslint .`, `npx tsc --noEmit` and `npm run build` must pass, and the change must be tried in a browser.
