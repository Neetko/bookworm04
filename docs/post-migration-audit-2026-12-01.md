# Post-migration audit — 1 December 2026

> **Outcome.** The audit ran in two passes on 1 December.
> - **Pass 1** reviewed the work and fixed four security bugs (findings 5–8).
> - **Pass 2** made the local demo and every test suite run the current TanStack app, added a local-only email/password sign-in, removed the Next app, and fixed the regressions that the ported tests exposed (findings 10–15).
>
> The status of findings 1–4 below reflects the end of pass 2. The final verification is at the end of this document.

## Why this audit

Between 17 November and 1 December the security remediation and the Next.js → TanStack Start migration were done quickly, with testing kept to a minimum. This audit re-checks that work: whether mistakes were made, whether obvious vulnerabilities were left open, and whether the test suites actually cover what production runs.

## Scope and method

- Static review of every TanStack Start server boundary in `apps/start/src`: request middleware (CSRF, cache, CSP nonce), the request-scoped Supabase adapter, auth/callback/logout, all 30 `/api/*` handlers, every service-role (`createAdminSupabaseClient`) call site, every `dangerouslySetInnerHTML` sink, and every raw PostgREST filter string.
- All existing automated gates, run locally from a clean dependency install.
- New **runtime** checks against the built Start server on a clean local Supabase. Real `@supabase/ssr` session cookies were used for throwaway users, so the signed-in production code path was tested for the first time.
- Not in scope: hosted production data, Supabase dashboard settings, Vercel configuration, or an interactive Google sign-in. Those still need a person with production access.

## Results of the existing gates

| Gate | Result |
| --- | --- |
| Root `pnpm lint` | Pass (1 pre-existing hook-dependency warning) |
| Root `pnpm typecheck` | Pass, **after** reinstalling dependencies (see finding 7) |
| Root `pnpm test` (Vitest) | 128 / 128 pass |
| Start `pnpm typecheck` + `pnpm build` | Pass |
| Start `pnpm audit` / root `pnpm audit` | 0 known vulnerabilities in both |
| Start `pnpm smoke:security` | Pass: fresh nonces, private/no-store, 404s, cross-origin and originless writes rejected, protected-page redirects |
| `pnpm test:e2e:local` (Playwright + RLS, clean reset) | 30 / 32 pass on the first run. `follow-idempotency` passed on rerun (timing flake). `guest-browsing › catalog into a title discussion` fails reproducibly. **Both run against the legacy Next app, not production.** |

## Findings

### Process and coverage errors

1. **High — the browser/RLS suite does not test the production app.** `playwright.config.ts` starts `pnpm dev` at the repo root, which is the legacy Next app. Since the cutover, the "Local browser and RLS journeys" CI job has been checking the rollback code. The production TanStack app had only header/redirect smoke checks and validation unit tests. No signed-in Start behaviour was exercised automatically. The DB-policy specs (RLS, role audit, staff MFA, rewards) still apply, because they call Supabase directly.
   - **Fixed (pass 2):** Playwright now builds and serves the Start production bundle on `localhost:3101` with local Supabase. All 32 journeys were ported to the Start UI and pass.
   - `pnpm --dir apps/start smoke:boundaries` runs 18 signed-in boundary checks (17 plus the MFA check). CI runs it after the journeys.
2. **High (for the hiring demo) — local sign-in on the TanStack app is a dead end.** The README tells reviewers to run `apps/start` on `:3101` and says no Google credentials are needed. However, the Start `/auth` page only has a Google button. Local Supabase has Google disabled, so the button lands on `{"error_code":"validation_failed","msg":"Unsupported provider: provider is not enabled"}`. The email/password demo login (`demo@bookworm.test`) existed only in the legacy Next app on `:3000`. Local `additional_redirect_urls` also listed only `:3000`.
   - **Fixed (pass 2):** finding 10.
3. **Medium — documentation overstates two things.**
   - The cutover record says the browser/RLS jobs "remain required" release gates. They do, but they test Next (finding 1).
   - It also says external submissions "enter the existing staff-review workflow". In fact the canonical `titles` row is created immediately with the service role and is publicly visible. Staff review only governs genres, work matching, and the cover.
   - **Fixed (pass 2):** both documents now carry dated correction notes, and the README describes the demo and tests accurately.
4. **Low — a failing legacy test is unexplained.** The `guest-browsing` catalog → title navigation test failed reproducibly on the Next harness.
   - **Resolved:** it passes against Start, and the Next harness was removed.

### Vulnerabilities and correctness bugs, fixed in this audit

5. **Medium — repeated like/unlike sent a fresh notification every time** (`features/titles/social.server.ts`). Any signed-in reader could flood another reader's notifications with no quota.
   - *Fixed:* a like notification is skipped if the same actor has already notified the same recipient for the same review/post.
   - *Verified:* before the fix, 2 likes produced 2 notifications. After it, 4 toggles produce 1.
6. **Medium — external catalog ingestion had no rate limit** (`features/titles/external.server.ts`). Each call can create a public `titles` row through the service role and spends Google Books quota.
   - *Fixed:* a per-account cap of 10 submissions per hour, checked before any Google fetch or write.
   - *Verified:* returns 429 at the cap. Before the fix, the request went through to Google.
7. **Medium — non-atomic suggestion approval** (`features/staff/staff.server.ts`). The title update and the suggestion status update ran in parallel. If another moderator dismissed the same suggestion at the same time, the canonical title was still rewritten.
   - *Fixed:* the pending suggestion is claimed first with a conditional update. The title changes only if that claim succeeds; otherwise the response is 409.
8. **Low/Medium — a password-level staff session could add a second authenticator** (`/api/staff/mfa` `enroll`). This is defence in depth over Supabase's own AAL rules.
   - *Fixed:* enrolment is refused (409) when a verified TOTP factor already exists.
   - *Verified:* a real AAL1 session on a moderator with a verified factor gets 409, and no factor is added.

### Environment

9. **The local `node_modules` was stale.** The lockfile pins zod 4.6.7, but zod 3.25.67 was installed, which made `typecheck` and two unit tests fail with misleading errors. `apps/start/node_modules` was missing. Run `pnpm install --frozen-lockfile` at the root **and** in `apps/start` after pulling. Local Node is 22.18; the repo requires ≥ 22.22.

### Verified sound, no change needed

- Every mutating handler authenticates inside the handler and re-checks ownership. Service-role writes are always scoped by an ownership predicate (`eq(owner, profileId)`) after an RLS-scoped read.
- CSRF middleware covers server functions and every non-GET API request. Cross-origin and originless writes return 403 even with a valid session.
- Message HTML is sanitized on write, sanitized again on read, and previews are plain text. Stored `onerror`/`<script>`/`javascript:` payloads were stripped. Sent messages cannot be edited. Third parties get 404.
- Review/discussion HTML is sanitized on read. Titles' `description` is rendered as text, not HTML.
- Staff reads and writes require both a `user_roles` row and an AAL2 session. A role row alone gets 403.
- Raw `.or()` filters only interpolate validated UUIDs or parsed cursors. `ilike` values are passed as parameters. Wildcards in public catalog search are unescaped, which is a performance concern only.
- The CSP has a fresh 128-bit nonce, `'strict-dynamic'`, `script-src-attr 'none'`, no `'unsafe-inline'`, and `frame-ancestors 'none'`. No inline `style={{}}` attributes are in use.

## Pass 2 — local demo on the current app

The local demo previously meant two different apps: reviewers were sent to Start on `:3101`, but the only working login and every browser test used Next on `:3000`. Production runs no Next code, so the repository no longer carries any.

10. **Local-only email/password sign-in for Start.**
    - Added `POST /api/auth/password` and a sign-in/sign-up form, shown in the nav dialog and on `/auth`.
    - The form replaces the Google button only when `localPasswordAuthEnabled()` is true. That requires all of the following:
      - `BOOKWORM_LOCAL_PASSWORD_AUTH=1`;
      - not running on Vercel;
      - a loopback `PUBLIC_APP_ORIGIN`;
      - a loopback Supabase URL.
    - Hosted Supabase has email sign-in disabled, which is an independent fourth barrier.
    - The route returns 404 otherwise. It reads a bounded urlencoded body (4 KB), requires a password of at least 8 characters, and is covered by the CSRF middleware.
    - After sign-in it returns to the starting page. The return path is validated: a same-origin path only, with no `//`, backslash, whitespace, `/auth`, or `/api/`.
    - Unit tests cover the gate. A boundary check proves the route is 404 when the flag is off.
11. **The Next app was removed from the repository**: `app/`, `components/`, `hooks/`, `lib/`, `styles/`, `public/`, `middleware.ts`, and the Next/Tailwind/PostCSS configs.
    - The root package is now tooling-only: tests, DB, and lint.
    - Its `dev`, `build`, `start`, and new `demo` scripts delegate to `apps/start`.
    - ESLint now uses `typescript-eslint` plus `react-hooks` instead of `eslint-config-next`. This surfaced unused imports and an `any` in Start, all now fixed.
    - 23 unit-test files that only tested deleted `lib/` code were removed. Start tests were added for:
      - message sanitization (ported from the Next test);
      - the local-auth gate;
      - the image allowlist.
    - Rollback, if ever needed, is the previous Vercel deployment or Git history.
12. **The demo was missing its seeded covers and local avatars.**
    - The 30 seeded titles point at `/demo-covers/*.webp`, which only Next's `public/` served. Start's image filter also accepted only `https`, so local Storage avatars (`http://127.0.0.1`) were dropped.
    - Covers moved to `apps/start/public/demo-covers`. The filter accepts exactly `^/demo-covers/<slug>.webp$`, and accepts http Storage only when the configured Supabase itself is loopback. The CSP `img-src` follows the same rule.
13. **Regressions found by porting the journeys to Start, all fixed:**
    - **Onboarding gate missing.** A signed-up reader who had not finished setup could open `/diary`, `/messages`, `/notifications`, `/profile`, club management, the writer workspace, and the staff pages. Only Home enforced it. A shared `requireOnboardedReader` `beforeLoad` guard now covers all private routes.
    - **API method fall-through.** An undefined method on an API route (for example `GET /api/messages` or `GET /api/profile`) fell through to the HTML page renderer and returned `200 text/html`. Every `/api/*` route now has an `ANY` fallback that returns `405` JSON. No data was exposed.
    - **No 404 page.** A bare "Not Found" replaced Next's recovery page. A root `notFoundComponent` now restores the heading and the Search titles / Return home links.
    - **Accessibility.** Like buttons were announced only as "(0)". They now have names such as "Sign in to like posts (0 likes)". The staff authenticator-code and moderator-search inputs had placeholders but no labels; both now have accessible names.
14. **Local tooling.**
    - `pnpm dev` / `pnpm demo` (`scripts/local-app.mjs`) load the root `.env.local`, refuse a non-local Supabase, pin `localhost:3101`, and enable the local sign-in.
    - Vite now uses `strictPort`; before, it silently moved to `:3102`, which broke the fixed origin.
    - Local Supabase `site_url` and redirect URLs point at `:3101`.
    - In Vite dev only, `style-src` allows inline styles, because Vite injects CSS without a nonce and dev pages were unstyled. Production builds keep the nonce-only policy, and `smoke:security` asserts there is no `'unsafe-inline'`.
15. **CI.**
    - The Next build job was replaced by lint, typecheck (tooling and Start), unit tests, and the tooling audit.
    - The journey job installs Start, runs the Playwright suite against the Start build, then runs `smoke:boundaries` with the local sign-in disabled.

## Open items

| Priority | Item |
| --- | --- |
| Medium | Perform the interactive Google sign-in / logout / account-switch acceptance on production. Local tests cannot cover hosted OAuth. |
| Medium | Decide whether ingested titles should stay hidden until staff approval (for example a `review_status` column), or keep the current publish-then-review model, now documented. |
| Medium | The "suggest metadata" form was not ported (Start has duplicate reporting instead). Decide whether to port it. Title bookmarks were **dropped from the roadmap** on 1 December. |
| High | Production covers: 7 of 10 production titles show no cover. Confirm `GOOGLE_BOOKS_API_KEY` is set on Vercel, deploy `20261201120000_title_cover_provenance.sql`, then run `pnpm covers:backfill --remote` (dry run) and `--write` with the production service-role key. Covers are linked genuine covers only; see `docs/cover-sources.md`. |
| Medium | Titles with no genuine cover at Open Library or Google (for example regional translations) need a staff-chosen cover. Port the cover-choice step of the old suggest-metadata review, or add the cover to Open Library and link it. |
| Low | External search (`includeExternal`) has no per-account quota on Google calls. |
| Low | Club creation and custom-list limits use count-then-insert. Concurrent requests can exceed the cap slightly. |
| Low | Rendering 404 vs 405 for private API routes reveals which `/api/*` paths exist. This is acceptable for an open-source app. |
| Housekeeping | `tanstack-*-design-restoration.patch` (superseded) and `docs/design-restoration-handoff-2026-11-28.md` (stale) are untracked. Delete or archive them. |
| Decided | The separate local revert of `33b1f34` (shelves / first-publication year) was **not** shipped. Production keeps the token-plank shelves and the first-publication year, and Search Titles now shows the bare year without the "First published" prefix. |

## Final verification — 1 December 2026, after pass 2

| Check | Result |
| --- | --- |
| `pnpm lint` | Pass (1 existing `exhaustive-deps` warning in the writer page) |
| `pnpm typecheck` (tooling + Start) | Pass |
| `pnpm test` | 34 / 34 across 12 files |
| `pnpm build` (Start) | Pass |
| `pnpm audit`, `pnpm --dir apps/start audit` | 0 known vulnerabilities |
| `smoke:security` on the built Start server | Pass |
| `smoke:boundaries` (local sign-in **off**) | 17 / 17, plus the MFA check |
| `pnpm test:e2e:local` against the Start production build | **32 / 32** |
| Visual check of `pnpm demo` and `pnpm dev` | Styled pages, seeded covers, demo sign-in returns to the starting page, no broken images |

## Re-running these checks

```bash
pnpm install --frozen-lockfile && pnpm --dir apps/start install --frozen-lockfile
pnpm lint && pnpm typecheck && pnpm test && pnpm build
supabase start
pnpm test:e2e:local                       # resets LOCAL Supabase, builds + serves Start, runs all journeys
set -a; source .env.local; set +a
(cd apps/start && HOST=localhost PORT=3101 PUBLIC_APP_ORIGIN=http://localhost:3101 node .output/server/index.mjs &)
START_PREVIEW_URL=http://localhost:3101/ pnpm --dir apps/start smoke:security
pnpm --dir apps/start smoke:boundaries
supabase db reset --local                 # clean seed again before a demo
```
