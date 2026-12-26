# Agent task protocol

A task in `tasks.md` names what to build, its acceptance criteria and its gates. This file holds what is the same for every task.

## Loop

1. The orchestrator copies the batch's gates into `.unlazy/<feature>/<batch>.md`.
2. **Developer** takes the tasks in order. Per task: read `AGENTS.md`, the task and the FR sections it names; write the failing test; implement; run the task's `CHECK:` and the standard gate; commit and push. Reports: files changed, gates, acceptance criteria, deviations, blockers.
3. The machine checks are green on the branch head. Only then does an agent read the diff.
4. **Code reviewer** reads the batch diff, whole touched files, callers and tests. Returns `APPROVED` or `CHANGES` with blocking findings. Checks: scope; access policy used on every read; no gifting data in owner responses; input validated by a contract schema; no user text outside translations; accessibility; errors leak nothing. A task marked "reviewed first" is reviewed alone, before the next one starts. The tester and the product check start on the same commit.
5. **Tester** proves each criterion, then tries to break it (empty, huge, unicode, concurrent, expired session, other user's id), as deep as the risk asks. Returns added tests, coverage, suite summary lines and failures.
6. **Product check** walks the batch's user stories against the spec and the design. Returns `ACCEPTED` or `CHANGES`.
7. The developer fixes the findings of all three together; one re-check covers the fixes and what they touch, nothing more.
8. The orchestrator re-runs every gate, ticks the tasks and commits.

## Ground rules

- One branch per phase, one commit per task.
- A test file is added by the developer or the tester; the developer never edits a tester's test to make it pass. If one contradicts the spec, the tester or the orchestrator changes it and says why in the commit.
- Secrets, tokens and real personal data never enter the repository, logs, fixtures or a chat. The repository is public.
- A missing credential or a product decision blocks with `Blocked: OWNER: <exact question>`; carry on with independent tasks.
- A bug found outside the batch becomes a new task.
