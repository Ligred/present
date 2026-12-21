# Implementation plan: present MVP

Spec: [spec.md](spec.md). Data: [data-model.md](data-model.md). API: [contracts/api.md](contracts/api.md). Decisions: [research.md](research.md). Tasks: [tasks.md](tasks.md).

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
  src/ui/                   design system components
apps/api            NestJS 12
  src/modules/<module>/     controller, service, repository, domain/ (pure rules)
  src/modules/access/       the only place that decides who can read what
packages/contracts  Zod schemas and types for every request and response
e2e                 Playwright (mobile viewports)
```

Modules: `auth`, `users`, `groups`, `wishlists` (with items), `gifting` (claims and pools), `events` (with Secret Santa), `link-preview`, `access`, `health`.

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
- The Content-Security-Policy allows Turnstile. Local and CI runs use Turnstile's test keys.
- Cloudflare Turnstile on sign-in, registration, password reset and guest entry, because the publishable key lets anyone call Supabase Auth directly.
- Rate limits on invite acceptance and link preview, stored in Postgres (memory is per instance on serverless). Share tokens are too long to guess, so reads are not limited.
- Content-Security-Policy and the usual security headers on the web app, because the session lives in the browser.
- The server holds `SUPABASE_SECRET_KEY` (account deletion) and `APP_ENCRYPTION_KEY` (share tokens).
- CI: read-only default token, actions pinned by commit, no `pull_request_target`, production secrets in a protected environment, secret scanning with push protection, Dependabot.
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
| E2E | Playwright | one journey per user story at 390×844, plus axe checks |
