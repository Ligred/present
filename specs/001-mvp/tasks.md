# Tasks: present MVP

Run every task through [the pipeline](../../docs/DEVELOPMENT_PIPELINE.md). One task, one commit `Tnnn: <title>`; one pull request per phase. `[J]` judgment, `[M]` mechanical, `[O]` owner does it by hand, `[P]` may run in parallel.
Every agent task also passes the **standard gate**: `vp check && vp run -r test && vp run knip && vp run fallow && echo STANDARD OK` (available from T001).

## Phase 0: owner setup (needed by T003 and T006)

- [ ] T000 [O] Create the accounts
  - Why: agents cannot create accounts or hold credentials.
  - Steps: two Supabase projects (production, preview) in an EU region; disable the Data API; a Google OAuth client, added as the Google provider in both; import the repository in Vercel; add the secrets named in `.env.example` to Vercel and GitHub.
  - Done when: `.env.example` names all have values in both places. Never paste a value into a chat or the repository.

## Phase 1: walking skeleton (PR 1)

- [ ] T001 [J] Workspace with Vite+, `apps/web`, `apps/api`, `packages/contracts`, knip, fallow, cspell, `.env.example`
  - AC: standard gate passes on a fresh clone; strict TypeScript 6; a DI-by-type test passes in `apps/api`.
  - CHECK: `vp install && vp check && vp run -r test && vp run knip && vp run fallow && vp run -r build && echo T001 OK` EXPECT: `T001 OK`
- [ ] T002 [M] CI workflow: standard gate and build on every pull request
  - AC: required check is red for a deliberately broken branch and green for main; no secrets used.
  - CHECK: `actionlint .github/workflows/*.yml && echo CI LINT OK` EXPECT: `CI LINT OK`
- [ ] T003 [J] Deploy `web` and `api` as Vercel Services; `/api/health`. Depends T000, T002
  - AC: preview URL serves the web app and `/api/health` on one origin; constructor injection works in the deployed function (else apply the fallback in research.md and record it).
  - CHECK: `node scripts/smoke.mjs "$PREVIEW_URL" && echo SMOKE OK` EXPECT: `SMOKE OK`
- [ ] T004 [J] Drizzle, migrations for every table in data-model.md, pooled connection, `/api/health/db`
  - AC: migrate from empty succeeds; constraints in data-model.md exist; RLS on every table.
  - CHECK: `vp run api#test:integration -- schema && echo SCHEMA OK` EXPECT: `SCHEMA OK`
- [ ] T005 [P] [M] App shell: routes, bottom navigation, themes, i18n uk/en, PWA manifest and service worker (FR-040 to FR-044). Depends T001 and the approved design
  - AC: installable; offline shows the offline state; no API response is cached.
  - CHECK: `vp run e2e -- shell && echo SHELL OK` EXPECT: `SHELL OK`
- [ ] T006 [J] Google sign-in, JWT guard, profile on first request, `/api/me`; password sign-in only in local and CI. Depends T003, T004, T005
  - AC: US1 1 and 3; expired, wrong-issuer and unsigned tokens get 401; the production build has no password form.
  - CHECK: `vp run api#test -- auth && vp run e2e -- sign-in && echo AUTH OK` EXPECT: `AUTH OK`

## Phase 2: groups (PR 2)

- [ ] T010 [J] `access` module: connections and membership predicates, rate limiter
  - AC: unit and integration tests for member, former member, stranger.
  - CHECK: `vp run api#test:integration -- access && echo ACCESS OK` EXPECT: `ACCESS OK`
- [ ] T011 [J] Groups and roles API (FR-011, FR-021) · CHECK: `vp run api#test:integration -- groups && echo GROUPS OK` EXPECT: `GROUPS OK`
- [ ] T012 [J] Invites API (FR-006) with expiry, use limit, revoke · CHECK: `vp run api#test:integration -- invites && echo INVITES OK` EXPECT: `INVITES OK`
- [ ] T013 [M] Group and People screens, join flow (US2) · CHECK: `vp run e2e -- groups && echo E2E OK` EXPECT: `E2E OK`

## Phase 3: wishlists (PR 3)

- [ ] T020 [J] Visibility predicate for all five options and the access matrix test (FR-001, SC-003) · CHECK: `vp run api#test:integration -- access-matrix && echo MATRIX OK` EXPECT: `MATRIX OK`
- [ ] T021 [J] Lists and items API, share links, link grants, signed-out view (FR-004, FR-006, FR-020 to FR-022) · CHECK: `vp run api#test:integration -- wishlists && echo LISTS OK` EXPECT: `LISTS OK`
- [ ] T022 [M] List, item and audience picker screens (US3) · CHECK: `vp run e2e -- wishlists && echo E2E OK` EXPECT: `E2E OK`

## Phase 4: claims (PR 4). First usable release

- [ ] T030 [J] Claims API with row lock (US4, FR-005, FR-022, FR-023), surprise test (SC-002), race test (SC-004) · CHECK: `vp run api#test:integration -- claims surprise && echo CLAIMS OK` EXPECT: `CLAIMS OK`
- [ ] T031 [M] Claim controls and "My gifts" · CHECK: `vp run e2e -- claims && echo E2E OK` EXPECT: `E2E OK`
- [ ] T032 [J] Account deletion (FR-012) · CHECK: `vp run api#test:integration -- account && echo ACCOUNT OK` EXPECT: `ACCOUNT OK`

## Phase 5: group gifts (PR 5)

- [ ] T040 [J] Pools API (US5, FR-003, FR-024); extend surprise test to pools · CHECK: `vp run api#test:integration -- pools surprise && echo POOLS OK` EXPECT: `POOLS OK`
- [ ] T041 [M] Pool screens · CHECK: `vp run e2e -- pools && echo E2E OK` EXPECT: `E2E OK`

## Phase 6: events and Secret Santa (PR 6)

- [ ] T050 [J] Draw as a pure function: property tests over 1,000 random groups with exclusions, impossible cases reported · CHECK: `vp run api#test -- santa-draw && echo DRAW OK` EXPECT: `DRAW OK`
- [ ] T051 [J] Events, RSVP, exclusions, draw, my-giftee API (US6) · CHECK: `vp run api#test:integration -- events && echo EVENTS OK` EXPECT: `EVENTS OK`
- [ ] T052 [M] Event screens · CHECK: `vp run e2e -- events && echo E2E OK` EXPECT: `E2E OK`

## Phase 7: link preview and release (PR 7)

- [ ] T060 [J] Link preview API (FR-030), tests for every blocked address class, redirect and DNS rebinding · CHECK: `vp run api#test -- link-preview && echo PREVIEW OK` EXPECT: `PREVIEW OK`
- [ ] T061 [M] Paste-a-link in the item form (US7) · CHECK: `vp run e2e -- link-preview && echo E2E OK` EXPECT: `E2E OK`
- [ ] T062 [M] Production migrations workflow, scheduled health check, encrypted database dump · CHECK: `actionlint .github/workflows/*.yml && echo CI LINT OK` EXPECT: `CI LINT OK`
- [ ] T063 [J] Release check: Lighthouse, axe, real-device install on iOS and Android (SC-001, SC-005) · CHECK: `node scripts/lighthouse.mjs && echo LH OK` EXPECT: `LH OK`
