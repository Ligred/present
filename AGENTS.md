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

## Commands

Toolchain is Vite+: `vp install`, `vp dev`, `vp check`, `vp test`, `vp run <script>`. Available after T001.

## Communication

The owner writes in Ukrainian; answer in Ukrainian. Code, commits and docs are in English.
