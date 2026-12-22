# Developer handoff

The owner runs the **Developer** role of [the pipeline](DEVELOPMENT_PIPELINE.md) in Claude Code on his own machine with the latest Claude Sonnet. A cloud orchestrator (Opus) runs code review, both testers, CI and the merge. This file is the Developer's brief; the current batch is at the end.

## Rules for the Developer session

1. Read `AGENTS.md`, `specs/001-mvp/spec.md`, `plan.md`, `tasks.md`, `research.md` and [AGENT_TASK_PROTOCOL.md](AGENT_TASK_PROTOCOL.md) first.
2. Work only on the branch named in the batch. Pull it before you start.
3. One task at a time, in the batch's order: failing test first, then code, then run the task's `CHECK:` and the standard gate. Do not start the next task until both print their `EXPECT:` token.
4. One commit per task, message `Tnnn: <title>`. Push after every commit.
5. Do not tick tasks in `tasks.md`, open or merge pull requests, or edit the spec, plan or pipeline. The orchestrator does that after review and tests.
6. No secrets, tokens or real personal data in code, fixtures, logs or commits. The repository is public.
7. If a task needs a credential, an account or a product decision, stop that task, write `Blocked: OWNER: <exact question>` in your report and go on with the next task that does not depend on it.
8. Stop after the batch. Report per task: files changed, gate output lines, acceptance criteria met, deviations, blockers.

## Current batch: 4 (T006, round 2)

- Branch: `phase-1-sign-in` (T006 replayed onto `main`; pull request #4). Work here, not on `t006-sign-in`.
- Gate C (code review) asked for changes, and gate T added tests. Fix in production code until CI is green:
  1. **Major, US1.2:** the code step is a dead end. After `email_not_confirmed` the app shows the code screen but sends no code, and there is no way to get a new one when a code expires. Add "send a new code" on the confirm step (its own CAPTCHA, `supabase.auth.resend({ type: "signup", ... })`), use it after `email_not_confirmed`, and cover it with an e2e test.
  2. **Registering twice:** after a page reload the code step has no password, so the first password keeps working (`use-auth-flow.ts`, `flow.ts`). The second password must be the only one that works after confirming, reload or not. Do not keep the password in storage; ask for it again on the code step if it is missing.
  3. **NUL and control characters in a display name** (PATCH `/me` and the name from the token) reach Postgres and give 500. Refuse them in the contract and strip them from token names; cut names at 80 characters without splitting a character.
  4. **Tests that predate the guard:** the probe controllers in `no-store.acceptance.test.ts` and `no-store.adversarial.test.ts` now get 401 from the global guard. Mark those test-only controllers `@Public()`; change nothing else in those files.
  5. **e2e `sign-in-acceptance.spec.ts`:** after signing in again with the password (line 55) and after a password reset (line 76) the Home heading never shows. Find the root cause. Fix it if it is the app; if the test assumes something the spec does not state, do not change the test: report it and the orchestrator decides.
- Minor, fix once in the same commit if small: fail fast when `SUPABASE_URL` is missing and strip a trailing slash; require the `is_anonymous` claim; only write `last_seen_at` when it is older than an hour; move focus to the heading when the auth step changes; show a message when CAPTCHA fails; a comment in `supabase/config.jsonc` that it is for local use only.
- Commit as `T006: fixes from code review and testers`, push, stop and report.
