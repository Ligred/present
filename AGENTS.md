# AGENTS.md

`present` is a mobile-first wishlist PWA that keeps the surprise: React, NestJS, Supabase, Vite+.

## Read only what the task needs

| Question | File |
| --- | --- |
| Where is the code for something, which locks, why is it built so | [ARCHITECTURE.md](ARCHITECTURE.md), its code map first |
| What must the app do (US, FR and SC numbers) | the named section of [docs/PRODUCT.md](docs/PRODUCT.md) |
| Tables, routes | [docs/DATA_MODEL.md](docs/DATA_MODEL.md), [docs/API.md](docs/API.md) |
| How it looks and moves | [design/DESIGN.md](design/DESIGN.md), [design/tokens.css](design/tokens.css) |
| What is left to do | [GitHub Issues](https://github.com/Ligred/present/issues), nowhere else |

## Process

Every feature, fix or change follows [docs/DEVELOPMENT_PIPELINE.md](docs/DEVELOPMENT_PIPELINE.md), run with the `develop-pipeline` skill. No work without an issue.

## Architecture rules

1. **One access policy.** Who can read something is decided only in `apps/api/src/modules/access`.
2. **Protect the surprise.** An owner-facing response never depends on claims or pledges; a pool never reaches its recipient. Every new or changed route is in `surprise.test`.
3. **Contracts first.** Every request and response is a Zod schema in `packages/contracts`.
4. **Modules own their tables**; others call their service. Domain rules are pure functions.
5. **The web app renders what the API returns**; it does not decide permissions.
6. **The repository is public**, issues included: no secrets, no real personal data, no recipe for a hole that is still open.

## Engineering rules

- **Test first** for domain rules, routes and critical screen state.
- **Money** is integer minor units with a currency code.
- **Words.** Every visible text, `aria-label` included, is in `i18n/uk.ts` and `i18n/en.ts`. Ukrainian never declines a person's name or assumes a gender.
- **Motion** uses only `transform` and `opacity` and stops with `prefers-reduced-motion`.
- **Behaviour comes from ui-sdk** (`@ui-sdk/react`): look in `apps/web/node_modules/@ui-sdk/react/docs/llms.txt` before building a control.
- No `any`, no dead code, no screen without a working API behind it, no generated output in git.

## Commands

Toolchain is Vite+: `vp install`, `vp dev`, `vp check`, `vp test`, `vp run <script>`. One integration file: `cd apps/api && vp test run -c vite.integration.config.ts <name>`.

## Communication

The owner writes in Ukrainian; answer in Ukrainian. Code, commits, issues and docs are in English.
