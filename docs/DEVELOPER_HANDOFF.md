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

## Current batch: 3 (T005b, round 2)

- Branch: `phase-1-skeleton` (pull first; history was rewritten on 2026-12-22, so reset your local branch to `origin/phase-1-skeleton` if it diverged).
- Gate T failed T005b. CI on the head shows six real failures: responses refused before any handler get no `Cache-Control: no-store`.
  - Malformed JSON body (400) and a body over the size limit (413), in both `no-store.acceptance.test.ts` and `no-store.adversarial.test.ts`.
  - Broken percent-encoding in a path, `GET /api/%E0%A4%A` and `GET /api/probe/number/%E0%A4%A`.
  - Fix in production code so the header is set before the body parser and before route matching, for the app built by `main.ts` and for the test apps. One way: a shared bootstrap function that both use, or Nest with `bodyParser: false` and the middleware registered first.
- Two tests assert a status the spec does not state. Change only these two, so they check the header whatever the status: "a 304 for a repeated GET keeps the header" (acceptance) and "POST with an unsupported charset may not be stored" (adversarial). Do not change any other tester assertion.
- Commit as `T005b: no-store also on responses refused before a handler`, push, stop and report.
