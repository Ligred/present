# Architecture

The one description of how `present` is built. What it does is in [docs/PRODUCT.md](docs/PRODUCT.md), its tables in [docs/DATA_MODEL.md](docs/DATA_MODEL.md), its routes in [docs/API.md](docs/API.md). Open only the section you need, and change it in the pull request that changes the code.

## Shape

```mermaid
flowchart LR
  B[PWA: React] -- sign in --> SA[Supabase Auth]
  B -- "/api/*, Bearer JWT" --> API[NestJS]
  API -- verify via JWKS --> SA
  API -- SQL --> DB[(Supabase Postgres)]
```

```
apps/web            React 19, TanStack Router and Query, Tailwind 4, ui-sdk, i18next, vite-plugin-pwa
  src/features/<feature>/   screens, components, hooks of one feature
  src/features/ui/          shared parts: sheet, confirm, action menu, avatar, buttons
apps/api            NestJS 12
  src/modules/<module>/     controller, service, repository, domain/ (pure rules)
  src/modules/access/       the only place that decides who can read what
packages/contracts  Zod schemas and types for every request and response
e2e                 Playwright (a phone; `*.desktop.spec.ts` in a window)
```

## Code map

Start here instead of searching the repository.

| Where | Owns |
| --- | --- |
| `packages/contracts/src` | request and response schemas: `me`, `groups`, `invites`, `wishlists`, `gifting` (claims), `pools`, `events`, `link-preview`; `text`, `values` (money too) and `cards` hold what they share |
| `apps/api/src/modules/access` | `predicates` (SQL: who can read a group, person, list, pool, event, who may be in a pool or event, whose names a drawn Santa hides), `group-rules`, `list-rules`, `pool-rules` and `event-rules` (pure: who may do what), rate limits |
| `apps/api/src/modules/auth` | JWT guard; a route is closed unless marked `@Public`, `@OptionalSession` or `@AllowGrouplessGuest` |
| `apps/api/src/modules/users`, `groups` | profiles; groups, members, invites, people; `lockLivePerson` makes one person's requests take turns |
| `apps/api/src/modules/wishlists` | lists, items, audiences, share links and tokens; `lockOwnList` before every change; `list-endings` for merge and deletion; `item-holds` is what giving needs of an item, `group-covers` what a group is shown with |
| `apps/api/src/modules/account` | deleting an account, merging a guest, cleanup: calls `release` and `hand` of each module that holds personal data |
| `apps/api/src/modules/gifting` | claims and "my gifts"; pools (`pools.service`: every change; `pool-states`: every read); `claim-rules` and `pool-rules` (pure: does it fit, the total); `claims.module` is the part lists and groups use: `claim-states` for readers, `claim-endings` for lost access, merge and deletion, which calls `pool-endings` and `event-endings`; `turn` is the lock they all take |
| `apps/api/src/modules/events` | events and Secret Santa: `events.service` (every change, in the turn of `gifting`), `event-states` (every read; pairs are never read here), `event-endings`, `santa-draw` (pure). Only `GET /events/:id/my-giftee` reads a pair, the caller's own |
| `apps/api/src/modules/link-preview` | reads a shop's page for a wish: `public-address` (which addresses are outside, and the only way out), `page-reader` (redirects, time, size), `product-facts` (pure: title, photo, price). Nothing else in the API may fetch an address that a person gave |
| `apps/api/src/no-store.ts`, `database/unreachable.ts` | headers of every answer; a database that does not answer is `503 DATABASE_UNAVAILABLE` |
| `apps/web/src/api` | queries and changes; `change` re-reads every screen after a change; `query-client` notices a sleeping database and asks until it wakes; answers are read with `readAnswer`, which drops fields that an installed, older app does not know |
| `apps/web/src/update.ts` | when a new version takes over an app that is open: never over a form, a sheet, a change being sent or a toast |
| `apps/web/src/toast.ts` | `say`: what is told once an action is over. A `Sheet` or a question that is open holds it back until it closes; what a sheet that stays open has done is said in the sheet |
| `apps/web/src/features/<feature>` | screens; `auth` has every way in and its frame (`entry-page`: pictures, step, title), which `invite` takes too, and the trip to Google and back (`google`: the answer comes to `/google`, whatever page it began on; the router settles it before any screen); `home` only puts together what the other screens read; `ui` holds shared parts (a long form in a `Sheet` has its button in `SheetFooter` and tells it what is unsaved with `use-unsaved`; a value chosen in a sheet of its own, such as a day or people, is a `PickField`; a `Sheet` with a `photo` is the window of a wish, `WishSheet`, which an owner's side gives no claims), `wishlists` adds a wish in steps (`new-item`) over one `use-draft`, which holds what was typed and what a shop’s page said, `create` what the create button offers and the forms it opens, `shell` the frame (`screen`: header row, width, `columns`), tab bar and rail, how a screen comes in (`moving`), a screen that says why there is none (`status-screen`: not found, offline, "waking up", a dead link) and a guest in no group |
| `scripts` | `.env` and demo data for the local stack (README); encrypted backup, restore and the drill that proves it ([docs/BACKUP.md](docs/BACKUP.md)); `lighthouse`: speed of the welcome screen and of Home, and axe on every screen ([docs/RELEASE_CHECK.md](docs/RELEASE_CHECK.md)) |
| `apps/*/test`, `apps/api/test/integration` | unit tests; tests on Postgres through `startApi` |
| `e2e/tests` | one journey per story; pictures for the product check in `test-results/screens` |

## Locks and tests to know

Locks are taken in one order: person (`lockPerson`), their lists, items, groups, profiles, then the rows that name a reader, and last the turn of claims, pools and events (`turn.ts`), after which nothing is waited for, so each claim, pool and event row is written once (a second write makes Postgres lock what the row refers to): whatever takes access away calls `claim-endings` as its final step, and every change to a pool or an event happens inside a turn (guest cleanup alone holds the guest's profile before their groups). `surprise.test` needs a call for every new route.

`*.acceptance` and `*.adversarial` tests belong to the tester.

## Why it is built this way

- **Modules own their tables.** Another module asks the owning service. A new feature is a new module, not edits across the app.
- **Domain rules are pure functions** (draw, pledge totals, visibility decision): fast unit tests without Nest or a database.
- **`access` returns SQL predicates**, so lists are filtered in the query and no endpoint can forget a check after loading.
- **Separate owner and reader response types.** The owner type has no claim fields, so a leak is a type error before it is a bug (FR-002).
- **Contracts package**: the client cannot drift from the API without failing the type check.

## Security

- The API verifies the Supabase JWT (issuer, audience, expiry, signature via JWKS) in a global guard; public routes are marked explicitly.
- Supabase Data API disabled; row level security enabled with no policies on every table, as a second lock.
- Secrets only in Vercel and GitHub settings. The repository is public: `.env.example` holds names only, workflows from forks get no secrets.
- Guests are Supabase anonymous users (`is_anonymous` in the token). For the caller, `access` reads that claim; for another user (role change, ownership, heir, the "guest" mark) it reads `profiles.is_guest`. Nothing outside `access` decides guest permissions.
- Local and CI runs use Turnstile's test keys.
- Cloudflare Turnstile on sign-in, registration, password reset and guest entry, because the publishable key lets anyone call Supabase Auth directly.
- Rate limits on invite acceptance and link preview, stored in Postgres (memory is per instance on serverless). Share tokens are too long to guess, so reads are not limited.
- Content-Security-Policy and the usual security headers on every page, because the session lives in the browser. Their one source is `vercel.json`. Scripts come only from us and from Turnstile, and never from text (`no-eval` in `packages/contracts` keeps zod from trying); requests go only to us and to Supabase; photos come from any shop, and a font's small part is inside the styles. `scripts/lighthouse.mjs` serves the same headers and fails when the policy stops something. An installed app keeps the headers it was saved with until a build changes `index.html`.
- The server holds `SUPABASE_SECRET_KEY` (account deletion) and `APP_ENCRYPTION_KEY` (share tokens).
- CI: read-only default token, actions pinned by commit, no `pull_request_target`, production secrets in a protected environment, secret scanning with push protection, weekly Dependabot updates, and an audit of the deployed packages that only warns.
- Logs carry ids, never tokens, emails or item text.

## Delivery

- Vercel Services: `/api/*` to `api`, everything else to `web`; region next to the database (both in the EU).
- Preview deployments use a second Supabase project (the free plan allows two), never production data.
- CI: `vp check`, type check, knip, fallow, unit, integration on a Postgres service, build, Playwright against a local Supabase.
- Vercel's automatic preview and production deploys are off. A GitHub Actions workflow on `main` runs migrations and then deploys; migrations are expand-only, a removal ships later.
- Database dumps are encrypted to a public key (the private key stays offline) and kept in private storage, not in public workflow artifacts.
- Fallback to Cloud Run: one container where the API also serves the built web files.

## Testing

| Layer | Tool | Covers |
| --- | --- | --- |
| Unit | `vp test` | domain rules, components |
| Integration | `vp test` + Postgres | repositories, access matrix (SC-003), surprise test (SC-002), claim race (SC-004) |
| E2E | Playwright | one journey per user story at 390×844, the layout at 834 to 1600 px, plus axe checks; pictures of the screens are the CI artifacts `screens-1` to `screens-4` |

## Decisions

| # | Decision | Why | Rejected |
| --- | --- | --- | --- |
| R1 | Vite + React SPA and a separate NestJS API | NestJS is a learning goal; no SEO need behind sign-in | Next.js full stack (less backend practice, two server models) |
| R2 | Supabase for Postgres and Auth only; all data goes through the API | one place for access rules; portable to any Postgres | client-side queries with RLS as the main policy |
| R3 | Drizzle ORM with SQL migrations | SQL stays visible, small cold start, typed access predicates | Prisma (heavier runtime), TypeORM |
| R4 | Zod schemas in `packages/contracts` shared by web and API | one definition of each request and response | class-validator DTOs duplicated on the client |
| R5 | Vercel Services: one project, `web` and `api` on one domain | no CORS, one rollback | two projects; Cloud Run (kept as fallback) |
| R6 | Vite+ (`vp`) for dev, check, test and build | owner's standard | separate ESLint, Prettier, Vitest setups |
| R7 | ui-sdk (`@ui-sdk/react`, beta) with Tailwind 4 | owner's standard; unstyled accessible behaviour | shadcn/ui |
| R9 | Production deploys only from GitHub Actions, after migrations | Vercel's Git auto-deploy would race the migration; preview protection is bypassed in tests with a secret | auto-deploy on push |
| R10 | Guests are Supabase anonymous sign-ins; upgrading links Google or email to the same user id | no own guest accounts or tokens; data stays on upgrade ([docs](https://supabase.com/docs/guides/auth/auth-anonymous/convert)) | a name-only session issued by our API |
| R11 | Auth email through Gmail SMTP with an app password, on a dedicated mailbox | free and needs no own domain; Supabase's built-in mailer reaches only team members | Resend and similar (need a domain); no email confirmation (unsafe account linking) |
| R12 | Email confirmation and reset use 6-digit codes, not links | a link would open in the browser, outside the installed app, and lose the pending invite | magic links |
| R8 | TypeScript 6, pinned | TypeScript 7 changes the compiler API that decorator tooling may use; revisit after the first deploy | TypeScript 7 now |

Not verified yet: that Vercel's own builder keeps decorator metadata. The fallback is to deploy the output of `vp pack` ([#55](https://github.com/Ligred/present/issues/55)).

## Free tier facts

- **Supabase Free**: 500 MB database, 1 GB storage, 5 GB egress, 50,000 monthly users, 2 active projects, no automatic backups, pauses after about a week of little database activity ([pricing](https://supabase.com/pricing), [pausing](https://supabase.com/kb/faqs/platform/free-project-pausing)). The built-in mailer sends only to team members, 2 an hour ([SMTP](https://supabase.com/docs/guides/auth/auth-smtp)), so auth email needs custom SMTP (R11). With custom SMTP, Supabase starts at 30 messages an hour.
- **Vercel Hobby**: personal or non-commercial use only ([terms](https://vercel.com/legal/terms)); 1,000,000 invocations and 4 active CPU hours a month, and features stop when exceeded ([plan](https://vercel.com/docs/plans/hobby)).
- **NestJS on Vercel** runs as one function from `src/main.ts` ([docs](https://vercel.com/docs/frameworks/backend/nestjs)). **Services** is in beta on all plans ([docs](https://vercel.com/docs/services)).
- **Serverless to Postgres**: shared pooler, transaction mode, port 6543, prepared statements off ([docs](https://supabase.com/docs/guides/database/connecting-to-postgres)). The direct host is IPv6 only, so CI migrations use the pooler in session mode.

## Risks

- A guest who clears the browser or changes phones loses access; their reservations stay until an admin removes them or the 90 days pass.
- Gmail has sending limits and may flag automated mail; if that happens, buy a domain and move to an email service.
- Anonymous sign-ins can be abused to fill the database: CAPTCHA, the Supabase per-IP limit and the cleanup of FR-014.

- Services and ui-sdk are both beta: pin versions; the API stays a plain Node server so Cloud Run remains possible.
- Database pause: a scheduled health check lowers the chance but is not a guarantee, and GitHub disables schedules in public repositories after 60 days without activity.
- No backups on the free plan: before real users, add a scheduled dump **encrypted before upload**, because artifacts of a public repository are readable by others.

## Known limits

- A pool, a claim and an event each have one writer at a time (`turn.ts`), which is plenty for family scale and would not be for thousands of people at once.
- A sheet on a page opened by a share link closes only by its button while offline.
