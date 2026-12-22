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

## Current batch: 6 (phase 2, screens and guests)

- Branch: `phase-2-guests`, from `main` after pull request #5 (T010–T012) is merged.
- Tasks, in order: **T015** phase 2 review follow-ups, **T013** group and people screens with the join flow, **T014** guests. All run against local Supabase; none needs the owner's accounts.
- T014 now also cleans up expired `rate_limits` rows. Later tasks carry what phase 2 left open: T030 releases claims on leave or removal, T040 hands over pools and handles group deletion with pools, T051 handles group deletion with events.
- One commit per task, push after each, stop after T014 and report.
