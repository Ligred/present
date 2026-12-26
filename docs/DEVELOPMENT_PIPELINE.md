# Development pipeline

Every feature, fix or change goes through this. Work never moves past a failed review or test.

```mermaid
flowchart TD
  I[0. Intake] --> A[1. Two analysts: product and engineering, then cross-critique]
  A --> GR{Gate R: requirements review}
  GR -->|changes| A
  GR --> P[2. Plan and tasks]
  P --> GP{Gate P: plan review}
  GP -->|changes| P
  GP --> D[3. Develop the batch, task by task]
  D --> MC[Machine checks green]
  MC --> GC{Gate C: code review of the batch diff}
  MC --> GT{Gate T: one tester, acceptance and adversarial}
  MC --> GU{Gate U: product check of the batch}
  GC --> F[Findings of all three, fixed together]
  GT --> F
  GU --> F
  F --> RC{One re-check of the fixes}
  RC -->|changes| F
  RC --> V[5. Re-run gates, tick, commit]
  V --> M[6. Close: docs, PR, merge when green]
```

## Roles and models

| Role | Model | Writes |
| --- | --- | --- |
| Orchestrator | latest Claude Opus | spec, plan, tasks, docs. No production or test code |
| Analysts, spec reviewer, code reviewer | latest Claude Opus | drafts and verdicts |
| Developer | latest Claude Sonnet | one task: failing test first, then code |
| Tester (acceptance and adversarial), product checker | latest Claude Opus | test files only; a verdict |

If a required model is unavailable, stop and ask the owner; record an approved exception with its date in `tasks.md`.

## Batches

A batch is the tasks of one phase that go into one pull request.

- Code review, the tester and the product check each run **once per batch**, on the whole diff. A task that others build on (marked "reviewed first" in `tasks.md`) gets its code review before the next task starts.
- The three work **at the same time on the same green commit**, each in a checkout of their own. Their findings are collected and fixed together, then checked once. Only a blocking finding that would make the others' work useless is fixed first.
- One tester does both jobs: proves every acceptance criterion, then tries to break the result. **Depth follows risk**: access, privacy, concurrency and anything that counts or divides get the full adversarial pass; plain screens get acceptance plus empty, long, error and offline states.
- The product check compares the batch with the user stories and the design: does the journey work, is anything missing, confusing or unsafe for the surprise.
- Machine checks (format, lint, types, unit, integration, e2e) are green before an agent reads the diff. Agents do not report what a tool already reports.
- After a fix, only the fix and what it touches are checked again, by the same agent where possible.
- An agent gets the task, the FR sections it names, the code map in `AGENTS.md` and the list of changed files, not every document.

## Rules

- Every agent starts fresh and gets files, not another agent's conversation. Nobody approves their own work.
- Findings are `blocker`, `major` (blocking) or `minor`, `nit` (fixed once, no new review round).
- Limits: 3 rounds for gates R and P; a task gets 5 (`[M]`) or 3 (`[J]`) rounds, then it is rewritten or split; if that stalls, ask the owner.
- A task is done only when the code review, the tester and the product check pass and every `CHECK:` prints its `EXPECT:` token.
- Never skip or weaken a test to get green.
- Stage 6: push, open the pull request; squash-merge it when every gate passed, CI is green on the head, nothing changed since and no owner question is open. Otherwise the owner decides.
- Run files live in `.unlazy/<feature>/` (ignored by git). `specs/<feature>/` and code are what stays.

How to run one task: [AGENT_TASK_PROTOCOL.md](AGENT_TASK_PROTOCOL.md).
