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

## Current batch: 4 (T006 review fixes)

- Phase 1 (T001, T002, T004, T004d, T005, T005b, T005c) is merged to `main`.
- T006 lives on `t006-sign-in`; the orchestrator rebases it onto `main` and opens its pull request, then runs code review and both testers.
- Wait for the orchestrator's findings in the T006 pull request before changing that branch. T003 and T004b still wait on the owner's accounts (T000).
