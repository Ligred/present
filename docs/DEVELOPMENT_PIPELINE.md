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
  GP --> D[3. Develop one task]
  D --> GC{Gate C: code review}
  GC -->|changes| D
  GC --> GT{Gate T: two independent testers}
  GT -->|failure| D
  GT --> V[5. Re-run gates, tick, commit]
  V --> M[6. Close: docs, PR, merge when green]
```

## Roles and models

| Role | Model | Writes |
| --- | --- | --- |
| Orchestrator | latest Claude Opus | spec, plan, tasks, docs. No production or test code |
| Analysts, spec reviewer, code reviewer | latest Claude Opus | drafts and verdicts |
| Developer | latest Claude Sonnet | one task: failing test first, then code |
| Tester A (acceptance), Tester B (adversarial) | latest Claude Opus | test files only |

If a required model is unavailable, stop and ask the owner; record an approved exception with its date in `tasks.md`.

## Rules

- Every agent starts fresh and gets files, not another agent's conversation. Testers never see each other's report.
- Findings are `blocker`, `major` (blocking) or `minor`, `nit` (fixed once, no new review round).
- Limits: 3 rounds for gates R and P; a task gets 5 (`[M]`) or 3 (`[J]`) rounds, then it is rewritten or split; if that stalls, ask the owner.
- A task is done only when both testers pass and every `CHECK:` prints its `EXPECT:` token.
- Never skip or weaken a test to get green.
- Stage 6: push, open the pull request; squash-merge it when every gate passed, CI is green on the head, nothing changed since and no owner question is open. Otherwise the owner decides.
- Run files live in `.unlazy/<feature>/` (ignored by git). `specs/<feature>/` and code are what stays.

How to run one task: [AGENT_TASK_PROTOCOL.md](AGENT_TASK_PROTOCOL.md).
