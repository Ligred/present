# Agent task protocol

A task in `tasks.md` names what to build, its acceptance criteria and its gates. This file holds what is the same for every task.

## Loop

1. The orchestrator copies the task's gates into `.unlazy/<feature>/<task>.md`.
2. **Developer** reads `AGENTS.md`, the spec, the plan and the task; writes the failing test, implements, runs the gates, reports: files changed, gates, acceptance criteria, deviations, blockers.
3. **Code reviewer** reads the diff, whole touched files, callers and tests. Returns `APPROVED` or `CHANGES` with blocking findings. Checks: scope; access policy used on every read; no gifting data in owner responses; input validated by a contract schema; no user text outside translations; accessibility; errors leak nothing.
4. **Testers** in parallel: A proves each criterion; B tries to break it (empty, huge, unicode, concurrent, expired session, other user's id). Each returns added tests, coverage, suite summary lines and failures.
5. The orchestrator re-runs every gate, ticks the task and commits.

## Ground rules

- One branch per phase, one commit per task.
- Secrets never enter the repository, logs, fixtures or a chat.
- A missing credential or a product decision blocks with `Blocked: OWNER: <exact question>`; carry on with independent tasks.
- A bug found outside the task becomes a new task.
