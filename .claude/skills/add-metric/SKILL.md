---
name: add-metric
description: Add a new metric, data source or report card to Liveability (Swiss or US), or replace the source behind an existing one. Covers licence, API route, card, map layer, compare, score and site copy.
---

# Add a metric

Work through the steps in order. Steps 1 and 2 can end the task: if the licence or the data isn't good enough, stop and say so.

## 1. Licence

- Find the terms on the provider's own site and quote the sentence that allows our use, with its URL.
- Liveability is a public website and may earn money later, so "non-commercial only" or "on request" means asking the provider first. Draft that email.
- If permission is pending, build it behind a flag in `lib/flags.ts` that is off by default (see `radonEnabled`, `fracTrackerEnabled`).
- Note the exact attribution the provider requires, and whether results may be cached or stored.

## 2. Check the data with real requests

Call the source for these before writing any UI, and show the raw answers:

- Switzerland: Bahnhofstrasse 1 in Zürich, a small village, and an address in a canton other than Zürich
- US: 350 5th Ave in New York, a rural address, and one in Alaska or Hawaii
- a point where the source should have no data

Write down: the unit, the year, how fine the data is (address, 1 km grid, tract, city, canton), what "no data" looks like, how often it updates, and any rate limit. If the finest level is a city or canton, the card has to say so.

## 3. Server

- Source code goes in `lib/`: `lib/<name>Source.ts` for Switzerland, `lib/us<Name>Source.ts` for the US. Use the shared helpers: `lib/geoAdmin.ts` for geo.admin.ch, `lib/usUpstream.ts` for US sources.
- Set a timeout. Cache the parsed result with `unstable_cache` per rounded coordinate. Throw on temporary failures inside the cache, so an error is never cached.
- Add the route under `app/api/` or `app/api/us/`, with its guard and coordinate check. If the provider has a limit for us as a whole, use `consumeSharedQuota`.
- Return a status that separates a value, no data, not covered here, and a temporary error.
- Large or rarely changing datasets: import them with a script in `scripts/` to `lib/data/` or a Supabase table, not live per request.

## 4. Report

- Types in `lib/types.ts`.
- Switzerland: `lib/providers.ts`, `lib/addressReport.ts`, `lib/metrics.ts`, then the card in `components/AddressResults.tsx`.
- US: `lib/usMetrics.ts`, `lib/usPreload.ts`, `lib/usReport.ts`, `components/useUsResults.ts`, then the card in `components/UsResults.tsx`.
- Wrap the card in `<MapCard id="…">` and put it in the section where people would look for it.
- Reuse `components/MetricCard.tsx`, or the card styles in `RiskCards.tsx` and `UsMetricCards.tsx`.
- Explain the metric in `lib/metricInfo.ts`: what it means, how it's calculated, its limits, and a link to the source.
- If it can be drawn, add a layer in `components/report/layers.ts`. A new tile host also needs `img-src` in `lib/csp.ts`.
- Rate it Good, Fair or Poor only if there is an official limit or a scale you can point to. Otherwise show the value unrated.

## 5. Everywhere else it shows up

- Compare: a row in `components/compareRows.ts`. Set `rank` only when "better" is unambiguous. Reports saved earlier don't have the metric: show "Not in saved report".
- Shared links (`/r/[id]`) and saved addresses use the same cards: check both.
- Priorities on `/start`: if it fits one, add its card id to `PRIORITY_CARDS` in `lib/priorities.ts`.
- Liveability Score: leave it out by default. Changing the score changes every address, so propose the weight and the effect on a few addresses, and wait for a yes.

## 6. Copy

Update these in the same commit, for both states of `US_ENABLED`:

- `lib/metricCopy.ts` (both homepages) and the sections of `components/home3d/HomePage3D.tsx`. While the homepage A/B test runs, change both or neither.
- `app/how-it-works/page.tsx`: method, and how fresh the data is
- `app/about/page.tsx` and the credits in `components/Footer.tsx`
- `app/privacy/page.tsx` or `lib/legal/thirdPartyServices.ts` if the browser or our server sends data to a new company: propose the wording, don't edit it

## 7. Check and ship

- Try the addresses from step 2 in the running app, plus the source being down (block the request) and a guest over the limit.
- Compare at least one figure with the provider's own website, and say which one.
- Then follow the `ship-check` skill.

Finish with: the source and licence, what level the data describes, its known gaps, anything the owner has to do, and which addresses you checked.
