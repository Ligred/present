# AGENTS.md

`present` is a mobile-first wishlist PWA. Read [specs/001-mvp/spec.md](specs/001-mvp/spec.md) and [plan.md](specs/001-mvp/plan.md) before any change.

## Process

Follow [docs/DEVELOPMENT_PIPELINE.md](docs/DEVELOPMENT_PIPELINE.md).

## Architecture rules

1. **One access policy.** Who can read something is decided only in `apps/api/src/modules/access`.
2. **Protect the surprise.** An owner-facing response never depends on claims or pledges; a pool never reaches its recipient.
3. **Contracts first.** Every request and response is a Zod schema in `packages/contracts`.
4. **Modules own their tables**; others call their service. Domain rules are pure functions.
5. **The web app renders what the API returns**; it does not decide permissions.
6. **The repository is public**: no secrets or real personal data, in code, fixtures or screenshots.

## Code map

Updated once per phase, in the pull request that closes it.

| Where | Owns |
| --- | --- |
| `packages/contracts/src` | request and response schemas: `me`, `groups`, `invites`, `wishlists`, `gifting` (claims), `pools`, `events`, `link-preview`; `text`, `values` (money too) and `cards` hold what they share |
| `apps/api/src/modules/access` | `predicates` (SQL: who can read a group, person, list, pool, event, who may be in a pool or event, whose names a drawn Santa hides), `group-rules`, `list-rules`, `pool-rules` and `event-rules` (pure: who may do what), rate limits |
| `apps/api/src/modules/auth` | JWT guard; a route is closed unless marked `@Public`, `@OptionalSession` or `@AllowGrouplessGuest` |
| `apps/api/src/modules/users`, `groups` | profiles; groups, members, invites, people; `lockLivePerson` makes one person's requests take turns |
| `apps/api/src/modules/wishlists` | lists, items, audiences, share links and tokens; `lockOwnList` before every change; `list-endings` for merge and deletion; `item-holds` is what giving needs of an item |
| `apps/api/src/modules/account` | deleting an account, merging a guest, cleanup: calls `release` and `hand` of each module that holds personal data |
| `apps/api/src/modules/gifting` | claims and "my gifts"; pools (`pools.service`: every change; `pool-states`: every read); `claim-rules` and `pool-rules` (pure: does it fit, the total); `claims.module` is the part lists and groups use: `claim-states` for readers, `claim-endings` for lost access, merge and deletion, which calls `pool-endings` and `event-endings`; `turn` is the lock they all take |
| `apps/api/src/modules/events` | events and Secret Santa: `events.service` (every change, in the turn of `gifting`), `event-states` (every read; pairs are never read here), `event-endings`, `santa-draw` (pure). Only `GET /events/:id/my-giftee` reads a pair, the caller's own |
| `apps/api/src/modules/link-preview` | reads a shop's page for a wish: `public-address` (which addresses are outside, and the only way out), `page-reader` (redirects, time, size), `product-facts` (pure: title, photo, price). Nothing else in the API may fetch an address that a person gave |
| `apps/api/src/no-store.ts`, `database/unreachable.ts` | headers of every answer; a database that does not answer is `503 DATABASE_UNAVAILABLE` |
| `apps/web/src/api` | queries and changes; `change` re-reads every screen after a change; `query-client` notices a sleeping database and asks until it wakes |
| `apps/web/src/features/<feature>` | screens; `home` only puts together what the other screens read; `ui` holds shared parts, `shell` the frame, tab bar, offline and "waking up" |
| `scripts` | `.env` and demo data for the local stack (README); encrypted backup, restore and the drill that proves it ([docs/BACKUP.md](docs/BACKUP.md)); `lighthouse`: speed of Home and axe on every screen ([docs/RELEASE_CHECK.md](docs/RELEASE_CHECK.md)) |
| `apps/*/test`, `apps/api/test/integration` | unit tests; tests on Postgres through `startApi` |
| `e2e/tests` | one journey per story; pictures for the product check in `test-results/screens` |

`*.acceptance` and `*.adversarial` tests belong to the tester. Locks are taken in one order: person (`lockPerson`), their lists, items, groups, profiles, then the rows that name a reader, and last the turn of claims, pools and events (`turn.ts`), after which nothing is waited for, so each claim, pool and event row is written once (a second write makes Postgres lock what the row refers to): whatever takes access away calls `claim-endings` as its final step, and every change to a pool or an event happens inside a turn (guest cleanup alone holds the guest's profile before their groups). `surprise.test` needs a call for every new route.

## Commands

Toolchain is Vite+: `vp install`, `vp dev`, `vp check`, `vp test`, `vp run <script>`. One integration file: `cd apps/api && vp test run -c vite.integration.config.ts <name>`.

## Communication

The owner writes in Ukrainian; answer in Ukrainian. Code, commits and docs are in English.
