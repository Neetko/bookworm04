# Bookworm development log

This is Bookworm's single maintained engineering history. It records the problem behind each major change, the decision taken, what was implemented, how it was checked, and the trade-off or follow-up left behind.

Older notes under `docs/archive/` are retained only as unmaintained source material. The former root changelog was removed because it mixed completed work with obsolete `/books`, `/library`, and tracked-book behavior. Current product and setup claims belong here and in the README.

## Product direction and engineering rules

Bookworm is a title-centric reading community. Canonical titles connect discovery, lists, progress, diary entries, reviews, discussions, social activity, clubs, notifications, and metadata suggestions.

The recurring engineering rule is defense in depth:

1. The interface presents the capability available to the current reader and explains locked actions.
2. Server actions authenticate the session, validate untrusted input, and enforce the product rule.
3. Postgres constraints, functions, and row-level security enforce the same boundary if a caller bypasses the interface.

The portfolio rule is equally strict: there is one maintained product. Demo-only differences are limited to local fixture data, fixture assets, and environment-specific authentication. Runtime fixes and features must work for both seeded and newly created readers and must be suitable for the hosted application.

---

## 1. Typed baseline and canonical title model — January to April 2026

### Problem

The inherited application mixed several identities for the same reading object. Runtime code referred to `books`, tracked books, library items, title records, and external API results. Routes and database assumptions had drifted. A successful TypeScript build could not prove that a review, list item, or progress entry referred to the same canonical work.

### Decision

Make `titles` the application identity and treat external records as evidence about a title, not as alternate product objects. Keep external source IDs, Open Library works, ISBN references, and editions in related tables. Route uncertain metadata through review instead of mutating a canonical title automatically.

### Implementation

- Moved active search, lists, progress, diary, reviews, discussions, and clubs to canonical title IDs.
- Added `title_sources`, `title_reference_works`, `reference_isbns`, and edition relationships.
- Established identifier-first matching:
  1. known external source mapping;
  2. pooled reference ISBN;
  3. primary title ISBN;
  4. title ISBN list;
  5. exact normalized title/author fallback.
- Added sanitization for rendered descriptions and server-side avatar resizing.
- Removed the superseded `/books` and `/library` surfaces after confirming Search Titles covered their intended journey.
- Preserved the old animated reader outside the route tree and documented how it may later become a verified public-domain reader from a canonical title page.

### Verification

- Production builds and type checks were restored at the baseline checkpoint.
- Unit coverage exercises title matching, local search, external result normalization, ingest preparation, and malformed external JSON.
- A legacy inventory records which routes and prototypes were removed, retained, or deferred.

### Trade-off / follow-up

Identifier-first matching is intentionally conservative: some possible duplicates need staff review rather than automatic merging. That adds workflow cost but protects catalog integrity. The public-domain reader remains a scoped roadmap item because text licensing, source verification, pagination, progress integration, and accessibility need deliberate design.

---

## 2. Reading record, genres, and read-gated engagement — March to November 2026

### Problem

Reading state was scattered across old tracking tables and interface-only flags. Genre labels varied between features. Reviews and discussions needed a durable definition of “read,” while guests still needed enough access to understand the product before creating an account.

### Decision

Use default title lists as the durable reading-state model and normalize genres into one shared set. Make finished-list membership the read signal. Keep engagement publicly readable, but require a signed-in finished reader for rating, review, discussion, and like mutations.

### Implementation

- Established default lists:
  - Planned Reading (`to-read`);
  - Current Reading (`current-reading`);
  - Finished Reading (`finished-reading`).
- Added page and audiobook-minute progress modes.
- Stored point-in-time progress with optional diary notes.
- Shared canonical genre values across title search, diary filters, clubs, rewards, onboarding, and metadata review.
- Implemented AND semantics for multi-genre filters: each selected genre narrows the catalog.
- Centralized default-list mutations in `lib/server/title-lists.ts`.
- Made reviews and title discussions visible to guests and unread readers.
- Added capability-driven locked states that explain whether sign-in or finishing is required.
- Enforced rating bounds and read-gated writes in server validation and Postgres.

### Verification

- Unit tests cover genre filtering, title capabilities, rating validation, server-action validation, and progress parsing.
- Browser journeys prove that a guest can browse engagement, an unread reader cannot contribute, read state survives reload, and a finished reader can write.
- Direct authenticated-client tests prove that bypassing the hidden or disabled interface still fails at the database.
- Progress journeys verify that valid progress appears in the diary.

### Trade-off / follow-up

Finished-list membership is simple and inspectable, but it does not yet model rereads or multiple completed sessions. Progress and diary data support future richer history without making that complexity part of the current release.

---

## 3. Onboarding, authentication, roles, and authorization — April to November 2026

### Problem

Early sign-up behavior depended on the page a reader happened to visit. A new account could navigate around onboarding, username checks were vulnerable to races, and public profile roles were being asked to serve as security roles. Hosted Google OAuth also made a cloned project unnecessarily hard to reproduce.

### Decision

Treat onboarding completion as a server-enforced account invariant, separate public profile labels from application authorization, and make local reproduction independent of third-party OAuth.

### Implementation

- Routed every new sign-up to onboarding, regardless of its source page.
- Added direct-navigation protection so an incomplete profile cannot bypass onboarding.
- Required a public username and at least one favorite genre before optional title-selection steps.
- Enforced normalized, case-insensitive username uniqueness in Postgres as well as in availability feedback.
- Moved application authorization to `user_roles`; `user_profiles.role` remains presentation data.
- Limited moderators to suggestion-review capabilities and reserved role-management operations for admins.
- Standardized user-owned operations on cookie-backed, user-scoped Supabase clients.
- Limited the service-role client to narrow trusted server workflows.
- Kept Google authentication as the hosted default while adding local email/password mode and disabling local confirmation delivery.
- Removed the obsolete Kinde compatibility route and documented its historical migration rather than presenting it as active setup.

### Verification

- Browser tests cover sign-up from the guest experience, required onboarding steps, direct-navigation prevention, returning-reader sign-in, and sign-out.
- Database constraints independently reject duplicate normalized usernames.
- Private pages and protected APIs reject anonymous requests.
- CI builds the Google-auth configuration, while the local browser suite uses deterministic email fixtures.

### Trade-off / follow-up

Local email mode deliberately differs from hosted Google only at the authentication provider boundary; all post-session product behavior is shared. Hosted OAuth still requires deployment-specific consent-screen and redirect configuration and therefore needs a manual release check in addition to automated local tests.

Favorite genres are stored but are not yet an editable profile preference or recommendation input. That is honest unfinished product work rather than a demo-only branch.

---

## 4. External discovery and reviewed metadata ingest — April to July 2026

### Problem

Remote catalogs are useful for discovery but inconsistent in identifiers, covers, descriptions, and availability. Directly importing or updating records from Google Books or Open Library risked duplicates and silent corruption. Repeating remote requests during a multi-step flow also made completion slow and unpredictable.

### Decision

Separate external discovery from canonical catalog changes. Reuse short-lived, reader-owned preview data, prefer durable identifiers, and require staff review for uncertain matches or metadata changes.

### Implementation

- Added unified local/external title discovery without treating every external result as a canonical title.
- Added suggestions and suggestion-to-work match records.
- Centralized trusted suggestion finalization so manual review and safe auto-approval share the same write path.
- Split ingest into genre selection and duplicate/work review.
- Added preview ownership, expiry, single-use state, and RLS.
- Reused preview data during final submission instead of refetching the same remote resources.
- Parallelized independent external matching and cover selection where safe.
- Made external API parsing fail-soft and tested malformed or incomplete payloads.
- Added indexes for suggestion review and frequent matching paths.

### Verification

- Unit tests cover Google Books parsing, Open Library parsing, title search merging, preview caching, ingest preparation, and canonical matching.
- Auth and ownership checks protect preview reuse and staff-only finalization.
- Local catalog browsing continues to work when no Google API key is configured.

### Trade-off / follow-up

The reviewed workflow favors correctness over one-click ingestion. External provider availability and quota remain dependencies for discovery, but not for the seeded local catalog. Overlapping historical ingest entry points should only be consolidated after production callers are mapped.

---

## 5. Activity, profiles, clubs, and writers' work — April to May 2026

### Problem

The application had isolated reading records but no coherent social context. Clubs needed more than a boolean membership flag: open groups, reviewed applications, private invitations, reading coordination, and member writing each have different visibility and lifecycle rules.

### Decision

Represent social behavior as explicit domain records. Keep reader following/activity separate from club membership. Give clubs named join policies and give writers' work its own content model instead of overloading reading-club tables.

### Implementation

- Added following relationships, reciprocal friend state, and activity events.
- Replaced synthetic profile activity with real events and added an authenticated following feed.
- Batched related profile loading for reviews and prevented duplicate reward events during edits.
- Added club policies: open, approval required, and invitation only.
- Added membership, applications, invitations, current-reading summaries, notifications, and owner management.
- Added writer-club drafts, participant-visible published works, paginated reading, likes, sanitized rich text, and plain-text list excerpts.
- Added server-side avatar resizing and reusable cover selection helpers for presentation performance.

### Verification

- RLS distinguishes public, participant, author-only, owner-only, and staff-only records.
- Browser coverage verifies the open-club join/leave journey and persistent member counts.
- Direct database checks later expanded to applications, invitations, notification boundaries, and owner-only transitions.
- Sanitization is applied before rich-text display, and author drafts remain private.

### Trade-off / follow-up

Writer-club actions have server and database protection but still need a dedicated browser journey. Club ownership transfer and deletion were not included in the initial lifecycle; owners are prevented from using the ordinary leave path until a deliberate transfer/delete design exists.

---

## 6. Reproducible showcase and protected journeys — November 2026

### Problem

A hiring reviewer could not reliably evaluate the project. Hosted Google OAuth required somebody else's credentials, sparse local data hid the social product, remote cover requests made presentation inconsistent, and manual clicking did not prove authorization boundaries.

### Decision

Build a deterministic local showcase on the real application. Use local email authentication only as an environment choice, seed representative catalog/community data, commit optimized fixture covers, and express the most important journeys as executable contracts.

### Implementation

- Rebuilt `supabase/seed.sql` around:
  - 30 genre-tagged titles;
  - locally committed, resized WebP covers;
  - five active community profiles;
  - one disposable login-ready demo reader;
  - reviews, progress, reading lists, clubs, notifications, and feed activity.
- Documented Node, pnpm, Docker, Supabase, environment mapping, destructive local reset behavior, and reviewer credentials.
- Added guest, new-reader, returning-reader, unread-reader, finished-reader, active-reader, applicant, owner, invitee, and direct-client journey contracts.
- Added Playwright coverage for browser behavior and direct Supabase calls.
- Added GitHub Actions jobs for lint, types, unit tests, production build, and a clean local database/browser suite.
- Pinned Node 22 and pnpm 10.
- Added unknown-error normalization and tests instead of unsafe client error casts.
- Iterated the guest mascot, dark-mode form contrast, hero copy, cover presentation, genre markers, and read-only discussion state through visual review.

### Verification

- `pnpm test:e2e:local` destroys and recreates only the local Supabase database, replays all migrations and fixtures, and runs with one deterministic worker.
- The Step 3 checkpoint recorded 73 passing unit tests and 18 passing browser/database-policy journeys, plus lint, typecheck, and production build.
- The counts are a dated checkpoint, not a permanent marketing claim; the entire release suite must be rerun after showcase changes.

### Trade-off / follow-up

Docker is a real prerequisite because the local demo exercises Auth, Postgres, Storage, RLS, and database functions rather than substituting an in-memory database. That setup is heavier than a static mock, but it reproduces the full-stack behavior under review.

Fixture credentials and activity must never be deployed as production data. The seed is intentionally isolated from runtime code and is never part of hosted migration commands.

---

## 7. Maintainability and approved legacy cleanup — November 2026

### Problem

Large action files, duplicated list mutations, superseded components, obsolete auth remnants, and old routes made the project harder to explain. At the same time, deleting unfamiliar code solely because it was unreachable risked erasing planned work.

### Decision

Inventory before deletion, remove only work explicitly confirmed as superseded, and refactor around protected journeys rather than performing a speculative rewrite. Preserve unfinished work when it has a credible product destination.

### Implementation

- Added the legacy/roadmap inventory before cleanup.
- Removed superseded `book-grid`, `search-bar`, `book-content-tabs`, and `club-edit-form` components.
- Removed the inactive Kinde compatibility surface and obsolete `/books` and `/library` routes.
- Preserved the reader prototype in documentation for later public-domain integration.
- Extracted reusable default-list services and the onboarding title-selection view.
- Kept framework entry points thin where practical and placed reusable domain logic under `lib/server`.
- Delayed splitting the club and ingest action files until behavior had dedicated journey coverage.

### Verification

- Repository searches confirmed removed components and routes had no active callers.
- Lint, typecheck, unit, build, and local journey checks passed at the Step 3 checkpoint.
- The inventory records intentional preservation and remaining caller decisions.

### Trade-off / follow-up

Some large files remain. That is a conscious preference for a tested, behavior-preserving split later rather than a broad movement-only refactor during release preparation. The club domain now has enough journey coverage for a safer structural extraction; writer-club authoring and overlapping ingest callers need more coverage first.

---

## 8. Club lifecycle and notification boundary hardening — November 2026

### Problem

An authorization audit showed that several interface and server-action rules were not true database boundaries. A direct signed-in client could insert membership into a restricted club, broadly rewrite an invitation, or forge notification content. Multi-write application and invitation responses could leave contradictory state if one request failed.

### Decision

Move lifecycle transitions into narrow transactional Postgres functions and remove direct authenticated writes to workflow tables. Make each transition pending-only, identity-derived, atomic, and idempotent. Treat notifications as lifecycle records with explicit resolution rather than best-effort interface decoration.

### Implementation

- Added transactional functions for:
  - open-club joining;
  - application submission, withdrawal, approval, and decline;
  - invitation creation, revocation, acceptance, and decline;
  - member departure and owner-driven removal;
  - recipient-scoped mark-one and mark-all notification reads.
- Each function derives the current profile, checks policy or ownership, locks affected rows, and updates membership, request state, activity, and in-app notification state together.
- Revoked direct membership, invitation/application mutation, and notification creation from ordinary clients.
- Created and backfilled explicit owner membership so catalog and detail counts agree.
- Prevented owner removal and ordinary owner leave.
- Added withdrawal, revocation, removal notifications, stable notification cursor pagination, explicit request payload validation, and count refresh after mutations/focus/visibility.
- Added indexes for recipient feed and unread-count queries.
- Synchronized current application-facing database types and schema constraints with the migration model.

### Verification

- Direct-client tests prove restricted membership insertion, invitation rewriting, and forged notification creation are rejected.
- Lifecycle tests prove pending-only transitions, repeated-response idempotency, notification resolution, and atomic membership/request results.
- Browser tests retain the ordinary open-club path while exercising real database state.
- Static checks cover explicit notification request shapes and supported presentation events.

### Trade-off / follow-up

Remaining deliberate work includes ownership transfer, invitation auto-expiry, a ban or rejoin cooldown for removed members, and a durable outbox for future email/push delivery. Constraining every historical notification event type also requires a production-data inventory.

The application and enforcement migration are mutually dependent during first production rollout. The safe release order is: back up and audit production, apply additive functions/indexes, deploy the matching application, verify club/notification smoke paths, then remove the old direct-write policies.

---

## 9. Showcase release and engineering story — November 2026, in progress

### Problem

The local application is reproducible, but the hiring-review experience also depends on a trustworthy repository, current screenshots, honest Home/About claims, responsive navigation, loading/error behavior, a public deployment, and proof that the hosted commit and database schema match.

### Decision

Treat presentation as a release discipline rather than a separate demo. Correct product claims, improve cross-device and failure states in shared runtime code, capture the real application, and publish one concise README plus this detailed log. Do not claim hosted parity until the same commit and migrations are deployed and checked.

### Implementation

- Reframed About copy around implemented catalog, progress, engagement, and club behavior.
- Added responsive navigation, visible keyboard focus, reduced-motion behavior, and a skip-to-content path.
- Added reviewer-facing loading, error, and not-found states.
- Enabled intentional Next.js cover optimization for supported remote sources while keeping local WebP fixtures.
- Updated generated Supabase types and the maintained Drizzle schema for current club/notification changes.
- Rewrote the README around a three-minute walkthrough, architecture, setup, checks, decisions, and limitations.
- Consolidated the obsolete changelog into this single maintained engineering log.
- Captured four optimized WebP screenshots from the real application: the desktop catalog, guest read-only
  discussion, populated signed-in feed, and mobile catalog. A reproducible Playwright capture script keeps them
  tied to product behavior rather than a design mockup.

### Verification

Local release verification completed on 17 November 2026:

- `pnpm check`: lint, TypeScript, 73 unit tests, and the optimized production build passed;
- `pnpm test:e2e:local`: a fresh migration/seed replay and all 22 browser plus direct-policy journeys passed;
- desktop and phone-sized reviewer journeys were inspected from the real application;
- the four committed showcase screenshots were inspected after WebP conversion (30–61 KB each).

Hosted release verification is intentionally not recorded as complete yet. Before tagging the showcase:

1. make the GitHub repository publicly accessible and confirm links while signed out;
2. integrate the portfolio branch into `main` through a passing pull request;
3. apply the staged production migration, deploy the same application commit, and record both versions;
4. run the read-only hosted smoke suite and manually verify Google OAuth;
5. tag the verified showcase release.

### Trade-off / follow-up

The existing Vercel URL is useful for deployment work but is not evidence of this branch until commit/schema parity is confirmed. The README states that limitation rather than allowing an older deployment to overstate the current project.

A public repository license remains an author decision. Public visibility does not grant reuse rights, so the release should explicitly choose a license or state that no license is granted.

---

## 10. Security remediation, TanStack Start cutover, and post-migration audit — 17 November to 1 December 2026

### Problem

A white-hat report showed several weaknesses in production:

- stored message XSS in the inbox, with no CSP;
- a vulnerable Next image optimizer;
- broad admin-browser reads and role writes;
- direct browser writes to messages, profiles, and storage;
- no rate limits.

At the same time, the app was moving from Next.js to TanStack Start. Both efforts were run quickly, with testing kept to a minimum.

### Decision

- Close the confirmed flaws at every boundary: application, database, and response headers.
- Move privileged writes behind authenticated server handlers that use a narrowly scoped service role.
- Then cut production over to TanStack Start on Vercel, keeping the Next deployment only as a rollback.
- Finally, audit the rushed work instead of assuming it was correct.

### Implementation

- **Security remediation (17–25 November):**
  - message sanitization on write and on read;
  - server-only message, profile, avatar, follow, and reward writes with database quotas;
  - removal of broad admin RLS reads and of direct `user_roles` writes;
  - audited role changes;
  - AAL2 required for staff at both the app and database layers;
  - Google-only hosted auth;
  - bounded Storage buckets.
  - Records: `docs/security-*-2026-11-17.md` and `docs/security-remediation-status-2026-11-25.md`.
- **TanStack Start (`apps/start`):**
  - every route and write was ported;
  - request-scoped Supabase SSR, CSRF middleware, a per-request CSP nonce, and private/no-store responses;
  - bounded JSON/form parsing;
  - responsive covers served without an image proxy.
  - Production `bookworm04.vercel.app` serves Start; PRs #58–#64 are merged. Record: `docs/tanstack-start-cutover-readiness-2026-11-25.md`.
- **Post-migration audit (1 December):** see `docs/post-migration-audit-2026-12-01.md`. Fixes made:
  - repeated like/unlike no longer floods notifications;
  - external catalog ingestion is capped per account;
  - suggestion approval claims the pending row before changing the title;
  - a staff session below AAL2 can no longer enrol an extra authenticator.
  - New `pnpm --dir apps/start smoke:boundaries` checks exercise signed-in Start behaviour against local Supabase.
- **Local demo on the current app (1 December, audit pass 2):**
  - The Next app was removed from the repository. The root is now tooling only, and `pnpm dev` / `pnpm demo` run `apps/start`.
  - Start gained a local-only email/password sign-in. It is gated on an explicit flag, not running on Vercel, and loopback addresses for both the app origin and Supabase.
  - Seeded covers and local Storage avatars now display.
  - Playwright runs every journey against the Start production build.
  - Porting the journeys exposed four Start regressions, all fixed:
    - a missing onboarding gate on private routes;
    - API routes answering undefined methods with `200 text/html`;
    - no recovery 404 page;
    - unlabelled like buttons and staff inputs.
- **Cover pipeline (1 December):** 7 of the 10 production titles showed no cover. Titles now link a **genuine** published cover (`apps/start/src/server/covers.server.ts`). Sources and their terms are in `docs/cover-sources.md`.
  1. Source order, first genuine image wins: the title's current link, Open Library by ISBN (edition record → cover ID), Open Library title/author search, Google Books volume, Google Books search. Search hits must agree on title and author.
  2. Each candidate is downloaded once and checked: it must decode, be at least 80×110 and book-shaped, and not be a blank or Google "image not available" placeholder. It is then **linked, not copied**, because the Google APIs Terms forbid permanent copies and Open Library asks sites to link covers. Open Library links use cover IDs, which its rate limit does not apply to.
  3. Nothing is generated. With no genuine cover the title shows a plain "No cover available" placeholder, and the backfill reports it as `MISSING` for staff.
  4. Attribution: "Cover from Open Library / Google Books" on the title page, "powered by Google Books" and "View on Google Books" on external results. The CSP now allows `*.archive.org`, where Open Library cover links redirect; before this, linked OL covers would have been blocked.
  - Ingest runs the pipeline before returning, with a 10 s budget. `pnpm covers:backfill` re-checks links (dry run) or repairs them with `--write`, and refuses hosted Supabase without `--remote`.
  - Migration `20261201120000_title_cover_provenance.sql` adds `titles.cover_source` (`openlibrary`, `google`, `bundled`, `manual`) and `cover_checked_at`.
  - A first version copied covers into Storage and generated typographic covers. It was replaced the same day: copying breaks Google's terms, and only genuine covers are wanted.
  - Local test on copies of the production titles: Dune, The Hobbit, Frankenstein, Penance and The Wise Man's Fear were linked from Open Library. *Kapija pobede* and *Tisuću žarkih sunaca* (regional translations) have no cover at Open Library or Google, so they need a staff-supplied cover.
- **Roadmap:** title bookmarks were dropped (1 December). The old `title_bookmarks` table is unused and left in place; dropping it would be a separate, deliberate migration.

### Verification

On 1 December, after both audit passes:

- Lint and typecheck (tooling + Start) passed.
- 47 / 47 unit tests passed (34 before the cover pipeline). These are Start-focused; tests of the deleted Next `lib/` were removed.
- The Start build passed, and both dependency audits found 0 advisories.
- `smoke:security` passed.
- `smoke:boundaries` passed 17 / 17 plus the MFA check, with the local sign-in off.
- `test:e2e:local` passed **32 / 32 against the Start production build**.

### Trade-off / follow-up

- Production Google sign-in, logout, and account-switch acceptance is still manual and outstanding. Local tests cannot exercise hosted OAuth.
- The suggest-metadata form (reader-proposed Open Library work merges and genre changes, reviewed by staff) was not ported; Start has duplicate reporting instead. It still needs a keep-or-drop decision.
- Production covers: confirm `GOOGLE_BOOKS_API_KEY` on Vercel, deploy the cover migration, then run `pnpm covers:backfill --remote` (dry run) and `--write` with the production service-role key. Titles left `MISSING` need a staff-chosen cover; see the options in `docs/cover-sources.md`.
- Ingested Google titles are public before staff review. This is now documented; whether to hold them back is a product decision.

---

## Current verification contract

Fast checks:

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

Clean local full-stack verification (TanStack Start production build against local Supabase):

```bash
pnpm test:e2e:local
pnpm --dir apps/start smoke:security
pnpm --dir apps/start smoke:boundaries   # needs a running Start build; local Supabase only
```

Read-only hosted smoke verification:

```bash
PLAYWRIGHT_BASE_URL=https://your-deployment.example pnpm test:e2e:prod
```

Maintenance rules:

- Add a positive journey and a negative authorization assertion for important user-owned mutations.
- Do not accept a hidden/disabled control as security.
- Keep tests state-independent with stable fixtures, unique temporary records, and cleanup.
- Never reset or seed a hosted database from the local showcase workflow.
- Record verification output at release time; do not keep undated test counts as marketing copy.

## Open engineering decisions

- Choose a repository license before public release.
- Implement club ownership transfer and deliberate deletion.
- Add invitation expiry and a member ban/rejoin-cooldown model.
- Add a durable external-notification outbox and retry worker.
- Add a dedicated writer-club browser journey.
- Decide whether to implement or archive the earlier threaded-discussion prototype.
- Build the planned verified public-domain reader from canonical title pages.
- Decide how long to retain the remaining `/track-reading` compatibility redirect.
- Turn stored favorite genres into editable preferences or recommendation input.
