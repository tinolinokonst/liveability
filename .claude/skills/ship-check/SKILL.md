---
name: ship-check
description: Check, commit, push and verify a Liveability change on the live site. Use when a change is finished, or when asked to ship, deploy, push or release.
---

# Ship a change

Stop at the first step that fails. Fix the cause and start again from step 1.

## 1. Before committing

- `git branch --show-current` says `main`, and this is not a worktree. If it isn't, say so and ask.
- `git pull`, then `git status`: only files you meant to change. No `.env`, keys, screenshots or scratch files. No deleted files the owner hasn't approved.
- `npx eslint .`, `npx tsc --noEmit` and `npm run build` all pass.

## 2. Try it

Use the production build (`npm run start`), not `next dev`.

- Bahnhofstrasse 1, Zürich and 350 5th Ave, New York, if the change touches the report or anything shared
- 375, 768 and 1440px wide: nothing overflows, overlaps or gets cut off
- signed out, and signed in if the change needs an account
- each state the change can show: loading, no data, error
- for a flagged change, both states of the flag
- no errors in the console

If you can't test something here (a missing key, an email, a real phone), say so. Don't imply it was tested.

## 3. Read what it says

- Is every number, claim and label on the changed screens true, and backed by the code or a named source?
- Do two parts of the page contradict each other?
- With `US_ENABLED` off, is every US mention gone?
- Do new analytics events carry no address, search text, email, priorities or household data?

## 4. Commit and push

- One commit per change, in the style of `git log`: `feat(report): …`, `fix: …`, `docs: …`. The body says why.
- If there is a migration or a new environment variable, tell the owner before pushing if the site breaks without it.
- `git push origin main`, then show `git log origin/main -1`.

## 5. Check it live

- Wait until Vercel reports the deployment as successful for this commit: `gh api repos/tinolinokonst/liveability/commits/<sha>/status`.
- Open the changed page on https://liveability.live and repeat the main check from step 2.
- If you can't reach Vercel or the site, say "pushed, not verified live" and what to check. Never say it's deployed on the strength of a push.
- If the live site is broken, say so at once and propose `git revert <sha>`.

## 6. Report

In a few lines: what changed, what you checked and where, what you could not check, and what the owner has to do, as exact steps.
