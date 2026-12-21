# Research and decisions (checked 2026-12-22)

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
| R8 | TypeScript 6, pinned | TypeScript 7 changes the compiler API that decorator tooling may use; revisit after T003 | TypeScript 7 now |

## Free tier facts

- **Supabase Free**: 500 MB database, 1 GB storage, 5 GB egress, 50,000 monthly users, 2 active projects, no automatic backups, pauses after about a week of little database activity ([pricing](https://supabase.com/pricing), [pausing](https://supabase.com/kb/faqs/platform/free-project-pausing)). The built-in mailer sends only to team members, 2 an hour ([SMTP](https://supabase.com/docs/guides/auth/auth-smtp)), so auth email needs custom SMTP (R11). With custom SMTP, Supabase starts at 30 messages an hour.
- **Vercel Hobby**: personal or non-commercial use only ([terms](https://vercel.com/legal/terms)); 1,000,000 invocations and 4 active CPU hours a month, and features stop when exceeded ([plan](https://vercel.com/docs/plans/hobby)).
- **NestJS on Vercel** runs as one function from `src/main.ts` ([docs](https://vercel.com/docs/frameworks/backend/nestjs)). **Services** is in beta on all plans ([docs](https://vercel.com/docs/services)).
- **Serverless to Postgres**: shared pooler, transaction mode, port 6543, prepared statements off ([docs](https://supabase.com/docs/guides/database/connecting-to-postgres)). The direct host is IPv6 only, so CI migrations use the pooler in session mode.

## Spike (done)

NestJS 12.7 with constructor injection by type ran under `vp test` and was bundled by `vp pack` with vite-plus 1.11.1. Not yet verified: that Vercel's own builder keeps decorator metadata. T003 checks it on the first deploy; the fallback is explicit `@Inject()` tokens or deploying the `vp pack` output.

## Risks

- A guest who clears the browser or changes phones loses access; their reservations stay until an admin removes them or the 90 days pass.
- Gmail has sending limits and may flag automated mail; if that happens, buy a domain and move to an email service.
- Anonymous sign-ins can be abused to fill the database: CAPTCHA, the Supabase per-IP limit and the cleanup of FR-014.

- Services and ui-sdk are both beta: pin versions; the API stays a plain Node server so Cloud Run remains possible.
- Database pause: a scheduled health check lowers the chance but is not a guarantee, and GitHub disables schedules in public repositories after 60 days without activity.
- No backups on the free plan: before real users, add a scheduled dump **encrypted before upload**, because artifacts of a public repository are readable by others.
