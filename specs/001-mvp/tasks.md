# Tasks: present MVP

Run every task through [the pipeline](../../docs/DEVELOPMENT_PIPELINE.md). One task, one commit `Tnnn: <title>`; one pull request per phase. `[J]` judgment, `[M]` mechanical, `[O]` owner does it by hand, `[P]` may run in parallel.
Tasks in a phase run in order unless marked `[P]`. Every agent task also passes the **standard gate**: `vp check && vp run -r test && vp run knip && vp run fallow && echo STANDARD OK` (available from T001).

**Exceptions to the pipeline**

- 2026-12-26: all roles run in the cloud from phase 3, where the latest Sonnet is not offered, so the Developer is the latest Opus. The reviewer, the tester and the product checker are separate agents. The owner asked for cloud-only work, one tester and a product check per batch.

## Phase 0: owner setup (needed by T003 and T006)

- [ ] T000 [O] Create the accounts
  - Why: agents cannot create accounts or hold credentials.
  - Steps: [docs/SETUP.md](../../docs/SETUP.md), in its order (checked against the code and the providers' documentation on 2026-12-26). The backup's own part comes after the first deploy: [docs/BACKUP.md](../../docs/BACKUP.md).
  - Done when: every value is where the tables of SETUP.md put it, in Vercel for production and preview and in GitHub. Never paste a value into a chat or the repository.

## Phase 1: walking skeleton (PR 1)

- [x] T001 [J] Workspace with Vite+, `apps/web`, `apps/api`, `packages/contracts`, `e2e` (Playwright), local Supabase config with seed and test users, knip, fallow, cspell, `.env.example`
  - AC: standard gate passes on a fresh clone; strict TypeScript 6; a DI-by-type test passes in `apps/api`.
  - CHECK: `vp install && vp check && vp run -r test && vp run knip && vp run fallow && vp run -r build && echo T001 OK` EXPECT: `T001 OK`
- [x] T002 [J] CI: standard gate, build, integration tests on a Postgres service and Playwright against local Supabase, on every pull request
  - AC: one placeholder integration and e2e test each, so the jobs run from the start; red for a deliberately broken branch and green for main; no secrets used by pull requests; actions pinned.
  - CHECK: `actionlint .github/workflows/*.yml && echo CI LINT OK` EXPECT: `CI LINT OK`
- [ ] T003 [J] Deploy `web` and `api` as Vercel Services; `/api/health`, create the deploy workflow. Depends T000, T002
  - AC: preview URL serves the web app and `/api/health` on one origin; the preview workflow moves one fixed address to each new preview, because Supabase, Google and Turnstile know addresses by name (docs/SETUP.md); constructor injection works in the deployed function (else apply the fallback in research.md and record it).
  - CHECK: `node scripts/smoke.mjs "$PREVIEW_URL" && echo SMOKE OK` EXPECT: `SMOKE OK`
- [x] T004 [J] Drizzle, migrations for every table in data-model.md, pooled connection, `/api/health/db`
  - AC: migrate from empty succeeds; constraints in data-model.md exist; RLS on every table.
  - CHECK: `vp run api#test:integration -- schema && echo SCHEMA OK` EXPECT: `SCHEMA OK`
- [ ] T004b [J] Add the migration step to the deploy workflow for preview and production: migrate, then deploy (R9), and a daily call of `GET /api/maintenance/cleanup` with `CRON_SECRET` (FR-014)
  - AC: Vercel's automatic preview and production deploys are both off; the preview workflow runs on manual start or a push to a branch of this repository, never for forks; a failed migration stops the deploy; verified by a real run on preview.
  - CHECK: `actionlint .github/workflows/*.yml && node scripts/smoke.mjs "$PREVIEW_URL" && echo DEPLOY OK` EXPECT: `DEPLOY OK`
- [x] T004d [J] Design: tokens (light and dark), type, components mapped to ui-sdk, key screens at 390 px and desktop, empty, error and loading states (`design/`)
  - CHECK: `test -f design/DESIGN.md && test -f design/tokens.css && echo DESIGN FILES OK` EXPECT: `DESIGN FILES OK`
- [x] T004e [O] Owner approves the design. Done when the approval is recorded here with its date.
  - 2026-12-22: the owner chose the design (design/DESIGN.md) and delegated design and code decisions to the agents; the design check that day found every review finding closed.
- [x] T005 [M] App shell: routes, bottom navigation, themes, i18n uk/en, PWA manifest and service worker (FR-040 to FR-044). Depends T001, T004e
  - AC: installable; offline shows the offline state; no API response is cached.
  - CHECK: `vp run e2e -- shell && echo SHELL OK` EXPECT: `SHELL OK`
- [x] T005b [J] `Cache-Control: no-store` on every `/api/*` response (FR-042), before any personal data is served. Depends T001
  - AC: a global middleware sets it, also on errors and 401/403; an integration test checks `/api/health`, `/api/health/db` and an unknown `/api` route.
  - CHECK: `vp run api#test -- no-store && echo NO STORE OK` EXPECT: `NO STORE OK`
- [x] T005c [M] Phase 1 review follow-ups (minor findings, fixed once, no new review round)
  - `DATABASE_URL` missing fails fast at start; pool `max` 1 with an idle timeout for serverless.
  - `group_invites.max_uses` null or at least 1; `gift_pools.group_id` and `events.group_id` without `ON DELETE SET NULL`; explicit names for the share and invite token unique constraints (update tests that use the old names).
  - The 503 health error shape becomes a Zod schema in `packages/contracts`.
  - Service worker: `theme-color` follows a system scheme change while "system" is chosen; iPadOS gets the install hint; the language names in `i18n/locale.ts` carry a comment that they are each language's own name.
  - CHECK: `vp check && vp run -r test && vp run api#test:integration && echo FOLLOWUP OK` EXPECT: `FOLLOWUP OK`
- [ ] T006 [J] Sign-in with Google and with email and password (register, confirm by code, reset), CAPTCHA, JWT guard, profile on first request, `/api/me`, optional birthday (US1.5, FR-016). Depends T003, T004, T005
  - AC: US1 1, 2 and 4; expired, wrong-issuer and unsigned tokens get 401; a guest token without a group gets 403 everywhere except `/me`; registering one email twice with different passwords and then confirming leaves only the second password working (if Supabase does not do this, set the password again after the code and end other sessions); Google sign-in over an unconfirmed registration is safe; a password reset ends other sessions; a direct sign-up without CAPTCHA against the hosted preview project is refused; an unconfirmed email cannot sign in.
  - CHECK: `vp run api#test -- auth && vp run e2e -- sign-in && echo AUTH OK` EXPECT: `AUTH OK`
  - 2026-12-22: email sign-in, the JWT guard, the profile and `/api/me` passed code review and both testers against local Supabase (PR #4). Still open, after T000 and T003: Google sign-in and Google over an unconfirmed registration; CAPTCHA refusal on the hosted preview project; hosted projects sign tokens with ES256 or RS256; hosted SMTP sends the codes; Google sign-in on `/invite` and `/shared` must not put the token from the fragment into `redirectTo` (FR-006), so keep it in `sessionStorage` meanwhile. Tick T006 when these pass.

## Phase 2: groups (PR 2)

- [x] T010 [J] `access` module: connections and membership predicates, rate limiter
  - AC: unit and integration tests for member, former member, stranger.
  - CHECK: `vp run api#test:integration -- access && echo ACCESS OK` EXPECT: `ACCESS OK`
- [x] T011 [J] Groups and roles API (FR-011, FR-021), removal revokes invites · CHECK: `vp run api#test:integration -- groups && echo GROUPS OK` EXPECT: `GROUPS OK`
- [x] T012 [J] Invites API (FR-006) with expiry, use limit, revoke; any registered member invites · CHECK: `vp run api#test:integration -- invites && echo INVITES OK` EXPECT: `INVITES OK`
- [x] T013 [M] Group and People screens, join flow (US2) · CHECK: `vp run e2e -- groups && echo E2E OK` EXPECT: `E2E OK`

- [x] T015 [M] Phase 2 review follow-ups (fixed once, no new review round)
  - Leaving a group also revokes the invites the leaver created, as removal does (they can no longer manage them).
  - Names also lose Hangul fillers, Braille blank, combining grapheme joiner, tag characters and line separators, so no name is invisible; length counts characters, not UTF-16 units.
  - Invite reads use `memberOf` from `access` (rule 1); the group limit lock goes through the users module or an advisory lock (rule 4).
  - The client address for the preview limit comes from `x-vercel-forwarded-for` only on Vercel, else the socket address.
  - A guest's name is set in the same transaction as the join.
  - A token without `is_anonymous` gets 401 (test).
  - CHECK: `vp run api#test:integration -- groups invites && echo FOLLOWUP2 OK` EXPECT: `FOLLOWUP2 OK`
- [ ] T014 [J] Guest entry from an invite, guest permissions in `access`, upgrade to Google or email, merge into an existing account, `DELETE /me` with auth-user deletion, cleanup of inactive and group-less guests including anonymous auth users without a profile and of expired `rate_limits` rows (US8, FR-013 to FR-015)
  - AC: an e2e journey joins as a guest, upgrades and keeps the membership; merge works after the invite has expired, and a failed sign-in changes nothing; a guest gets 403 on admin, group-creation, invite, share-link, `link` visibility and `/link-preview` routes; making a guest admin or owner is refused. Later tasks extend merge and deletion to their data.
  - CHECK: `vp run api#test:integration -- guests && vp run e2e -- guest && echo GUEST OK` EXPECT: `GUEST OK`
  - 2026-12-22: guest entry, email upgrade, merge, `DELETE /me` and cleanup passed code review and both testers (PR #6). Still open: upgrade and merge with Google (needs T000, as T006). Guest 403 on share links, `link` visibility and link preview moved to T021 and T060; the daily cleanup call to T004b. Tick T014 when Google passes.

## Phase 3: wishlists (PR 3)

- [x] T020 [J] Visibility predicate for all four options, former members and guests included, and the access matrix test (FR-001, SC-003); reviewed first · CHECK: `vp run api#test:integration -- access-matrix && echo MATRIX OK` EXPECT: `MATRIX OK`
- [x] T021 [J] Lists and items API, share links, link grants, signed-out view (FR-004, FR-006, FR-020 to FR-022), a guest gets 403 on share-link routes and on `link` visibility (moved from T014) · CHECK: `vp run api#test:integration -- wishlists && echo LISTS OK` EXPECT: `LISTS OK`
- [x] T022 [M] List, item and audience picker screens (US3) · CHECK: `vp run e2e -- wishlists && echo E2E OK` EXPECT: `E2E OK`
- [x] T023 [M] Phase 2 leftovers: `erase` checks the profile is still live; the cleanup test exercises `stillAbandoned` itself; no linter warnings about the unused `softButton` import and `owner` variable · CHECK: `vp check && vp run api#test:integration -- guests && echo FOLLOWUP3 OK` EXPECT: `FOLLOWUP3 OK`
- 2026-12-26: T020 to T023 passed code review, one tester and the product check of the whole batch (PR #7). Still open: signing in with Google on `/shared` (needs T000, as T006), and the visitor's words about taking a gift are ahead of the feature until T031.

## Phase 4: claims (PR 4). First usable release

- [x] T030 [J] Claims API with row lock (US4, FR-002, FR-005, FR-022, FR-023), route-enumerating surprise test (SC-002), race test (SC-004), claimer name rules, guest link access (FR-015), merge and deletion of claims, claims released when a claimer leaves or is removed from the group (FR-005), also when an item moves to a list the claimer cannot read; "no longer on the list" looks at the list and the item · CHECK: `vp run api#test:integration -- claims surprise && echo CLAIMS OK` EXPECT: `CLAIMS OK`
- [x] T031 [M] Claim controls and "My gifts"; a friend's list also says that the owner will not learn who takes what, and decide whether readers see the audience (US3.3) · CHECK: `vp run e2e -- claims && echo E2E OK` EXPECT: `E2E OK`
- [ ] T033 [J] Scheduled health check and encrypted database dump with a tested restore, before the first real users
  - AC: a dump from preview is restored into an empty database and the row counts match.
  - CHECK: `vp run restore-drill && echo RESTORE OK` EXPECT: `RESTORE OK`
  - 2026-12-26: built, and the restore proven against the local database and in CI (PR #8). Still open, after T000 and T003: the same drill with `SOURCE_DATABASE_URL` of the hosted preview, the variables and secrets of docs/BACKUP.md, a first run of Backup and Health by hand, and opening one stored dump with the real key. Tick T033 when these pass.
- 2026-12-26: T030 and T031 passed the code review, one tester and the product check of the whole batch, all three on one commit, then one re-check (PR #8). Decided: readers see a list's audience, with the names of only the groups they are in (US3.3). Left for later: toasts, confetti and the other motion of design/DESIGN.md; the "past" and "together" tabs of Giving come with phases 5 and 6; hiding givers' names from Secret Santa participants is part of T051.

## Phase 5: group gifts (PR 5)

- [x] T040 [J] Pools API (US5, FR-003, FR-024); organizer handover (FR-008) also on leave or removal, group deletion with pools, guest confinement in pools (FR-015), merge and deletion of pledges, extend surprise and access matrix tests to pools, and keep "recipient is the list owner and never a member" true when an item moves list or a list changes owner (guest merge, found in phase 1 testing) · CHECK: `vp run api#test:integration -- pools surprise && echo POOLS OK` EXPECT: `POOLS OK`
- [x] T041 [M] Pool screens · CHECK: `vp run e2e -- pools && echo E2E OK` EXPECT: `E2E OK`
- 2026-12-26: T040 and T041 passed the code review, one tester and the product check of the whole batch, all three on one commit, then one re-check (PR #9). Decided: a pool passes to its longest-standing registered member and never to a guest; a bought pool passes on too but is never cancelled by that; pledges may exceed the target; "bought" can be undone and "cancelled" cannot; money the organizer has survives a merge of accounts. Left for later: finished pools stay at the end of "Together" until the "past" tab comes with phase 6; pools of events are part of T051; toasts, confetti and other motion, and faces of people in lists, are still not in the app; whoever leaves a pool sees it no more, so the app tells an organizer with other people's money to write down whose it is.

## Phase 6: events and Secret Santa (PR 6)

- [x] T050 [J] Draw as a pure function: property tests over 1,000 random groups with exclusions, impossible cases reported · CHECK: `vp run api#test -- santa-draw && echo DRAW OK` EXPECT: `DRAW OK`
- [x] T051 [J] Events, RSVP, exclusions, draw, my-giftee API (US6), claimer names hidden from Secret Santa participants, guest confinement in events (FR-015), merge and deletion of event data, events with a person and their pools, group deletion with events, matrix and surprise tests extended · CHECK: `vp run api#test:integration -- events && echo EVENTS OK` EXPECT: `EVENTS OK`
- [x] T052 [M] Event screens · CHECK: `vp run e2e -- events && echo E2E OK` EXPECT: `E2E OK`

- [x] T053 [J] Account deletion for every entity (FR-012) and the settings screen (name, language, theme, delete) · CHECK: `vp run api#test:integration -- account && vp run e2e -- settings && echo ACCOUNT OK` EXPECT: `ACCOUNT OK`
- 2026-12-26: T050 to T053 passed the code review, one tester and the product check of the whole batch, all three on one commit, then one re-check and a short confirmation of the last fixes (PR #10). No way was found to learn who gives to whom, or of a pool, in any answer of the API. Found and fixed: cancelled events never left "Upcoming" and could fill Home; draws were uneven when exclusions left few of them; the word on the draw was cut off on a phone.
  - Decided (all in US4.1, US6 and the edge cases): a draw that would tell the organizer a pair for certain is refused; among three people, or when somebody has only two people left to give to, pairs can be guessed, which is allowed after a warning; a change of who takes part, or any change of exclusions, asks for a redraw and never tells whether the pairs respect it; the person an event is for sees who comes, but neither budget nor pools; kind, group and person of an event are fixed.
  - Left for later: a pool of an event starts from what is typed there, not from a wish on a list (the API can do both); the link to a photo in the profile and the home screen of the design (birthdays, "I am giving", groups, close people) are in no task yet; toasts, confetti and other motion, and faces of people in lists, are still not in the app.

## Phase 7: home screen, link preview and release (PR 7)

- [x] T064 [M] Home screen of the design (US2.4, spec "Home", FR-016, SC-005); it was in the design and in no task until 2026-12-26
  - AC: an e2e journey sees the nearest birthday with its count of free wishes and opens that list; marks a gift bought from Home; opens a pool, an event, a group and a person; each person is shown once. Someone in no group sees how to start, a guest no way to create a group.
  - AC: only existing reads are used, each already behind `access`, so Home can tell nobody more than the other screens: whoever is given to sees nothing of it on their own Home, a pool's recipient sees no pool, the pairs of a draw are not mentioned, and a birthday shows only to connections.
  - CHECK: `vp run web#test -- closest && vp run e2e -- home && echo HOME OK` EXPECT: `HOME OK`
- [x] T060 [J] Link preview API (FR-030), tests for every blocked address class, redirect and DNS rebinding, a guest gets 403 (moved from T014) · CHECK: `vp run api#test -- link-preview && vp run api#test:integration -- link-preview && echo PREVIEW OK` EXPECT: `PREVIEW OK`
- [x] T061 [M] Paste-a-link in the item form (US7) · CHECK: `vp run e2e -- link-preview && echo E2E OK` EXPECT: `E2E OK`
- [x] T062 [M] "Waking up" state when the database is paused, sign-in included · CHECK: `vp run e2e -- paused && echo E2E OK` EXPECT: `E2E OK`
- [ ] T063 [J] Release check: Lighthouse and axe signed in against the local stack, the owner signs in by hand on preview, a written script for SC-001, real-device install on iOS and Android (SC-001, SC-005) · CHECK: `node scripts/lighthouse.mjs && echo LH OK` EXPECT: `LH OK`
  - 2026-12-26: the machine's part is done and runs in CI on every push (PR #11); the figures and the script for SC-001 are in [docs/RELEASE_CHECK.md](../../docs/RELEASE_CHECK.md). Still open, after T000 and T003: signing in by hand on the preview, SC-001 with people, and installing on a real iPhone and Android. Tick T063 when these pass.
- [x] T065 [M] What the design has and the app does not, and a first release would miss (the whole canvas was compared with the code on 2026-12-26: no screen is missing)
  - Losing the connection takes the page away with everything typed into a form; the design keeps the page and only says so. `Waking` already does it for a sleeping database.
  - Back leads to one fixed place, not to where the person came from; a group and the profile have no way back at all but the tab bar.
  - A group's icon has to be typed as an emoji, and any text is taken; the design offers five ready ones.
  - A group's screen says "nothing here" for any error, and shows nothing while it loads.
  - Invites: no choice "for one person only" (the API has it); members see "Revoke" on the links of others and get an error; no system share sheet.
  - A guest who saves their access can get stuck at the code: the address is not shown, a new code cannot be asked for, and a reload loses the step.
  - Faces are only on Home, and the profile has no field for a photo link; people who did not come with Google stay a letter.
  - CHECK: `vp check && vp run -r test && vp run e2e && echo DESIGN GAPS OK` EXPECT: `DESIGN GAPS OK`
- 2026-12-26: T060, T061, T062, T064 and the machine's part of T063 passed the code review, one tester and the product check of the whole batch, all three on one commit, then one re-check (PR #11). Found and fixed: a page of nothing but open tags stopped the API for half a minute, an answer in another protocol was waited for without end, strange JSON-LD gave a 500, the first group made on Home led nowhere, and the preview would have been closed to everyone without a Vercel account. Decided: Home uses only reads that were there; a birthday leads it from 60 days ahead; a paste fills the form at once and never changes what was typed; an unclear price (`1,299`) is left empty; a guest sees that filling in needs an account; a refusal (4xx) is not asked again. Known and left: a database that accepts a connection and closes it at once is waited for until the platform ends the request (the driver tries again without a limit), and a name whose DNS server never answers holds one of Node's four lookup threads for a while.
- 2026-12-27: T065 passed the code review, one tester and the product check, all three on one commit, then one re-check (PR #12). No way was found to learn of a surprise from it. Found and fixed: a tap closed a half-written sheet behind the offline screen; an account could be left without a password after its code was accepted; lists that could not be read looked like no lists; Back went to and fro after an address opened directly; a long list name made the opened Secret Santa wider than a phone. Decided: a photo is a link (https, with no name or password in it), not an upload; the tab bar stays live offline, and leaving a page there gives up what was typed in it, as it does online; a chosen list of somebody takes the place of the last one in the history; the glass of the tab bar is denser than in the design (0.92 light, 0.88 dark), so its labels keep a contrast of 4.5 over anything; the API still takes any short text as a group's icon, so older icons stay. Known and left: a sheet on a page opened by a share link closes only by its button while offline.
- Later than the first release, from the same comparison: motion, toasts and confetti; collages of photos and the masonry of a list; the close button and the fixed foot of a sheet; the desktop layouts (a wide wish window, menus, two columns in a group and the profile); a calendar, a stepper, currency chips and six boxes for the code; "Wish list" in a member's menu and the number of members; words that explain the roles; who invites, on the invite; the date of a gift; a pool of an event started from a wish; who has not answered, before a draw; a question before signing out; the steps of installing on an iPhone; a guest's menu of three tabs. The English and dark frames of the canvas were not compared one by one.
