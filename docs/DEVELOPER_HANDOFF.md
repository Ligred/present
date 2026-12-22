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

## Current batch: 2 (finish phase 1)

- Branch: `phase-1-skeleton` (pull first: the orchestrator added tester files and edited `tasks.md`).
- Batch 1 (T001, T002, T004) and T004d, T005 passed code review and both testers.
- Tasks, in order: **T005b** `Cache-Control: no-store` on the API, then **T005c** phase 1 review follow-ups. Both are in `tasks.md`.
- Keep every existing test green; tests named `*.acceptance.*` and `*.adversarial.*` belong to the testers. If a follow-up changes a constraint name they use, update that test, nothing else in it.
- Skip T003, T004b and T006: they need the owner's accounts (T000). Stop after T005c and report.
