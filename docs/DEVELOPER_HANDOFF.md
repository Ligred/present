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

## Current batch: 7 (T013, T014, T015, round 2)

- Branch: `phase-2-guests` (pull request #6). Pull first: tester files were added.
- Gate C asked for one change, and gate T found two races. Fix in production code until CI is green:
  1. **Major, rule 1:** `groups.service.ts` `passOn` decides by itself that an heir is not a guest. Add a predicate in `access/predicates.ts` (for example `canInherit`: a profile that is not a guest and not deleted) and use it in `passOn`.
  2. **Join racing a merge or a deletion** (`guests.adversarial.test.ts` around lines 240 and 258): a membership is left for a deleted profile and counted. After taking the person's lock in `invites.service.ts`, check the profile is still live (`deleted_at is null`); do the same in `hand` and `erase`.
  3. **Join during a merge gives 500** (around line 276): the merge reads the member list before taking the person lock. Read it under the lock, so a duplicate membership cannot happen.
  4. **Cleanup re-checks** inside `erase`'s transaction that the guest still meets the rule (still group-less or still inactive) before deleting.
  5. **FR-013:** a guest without a group may only accept an invite and delete itself, so `PATCH /me` answers 403 for them (update the sweep's allowlist only for this).
  6. A `PATCH /me` that lands after deletion answers 401, not 500.
- Minor, fix once if small: keep valid flag tag sequences (`U+1F3F4`, tag letters, `U+E007F`) and strip only stray tags, with the flag case back in `display-name.test.ts`; refresh the session before remembering the guest token in `merge.ts`; the refused cleanup route answers like any unknown route.
- Commit as `T014: fixes from code review and testers`, push, stop and report.
