# Development pipeline (v3)

The pipeline of the owner's other project, Family Finance, brought here on 2027-01-02 and fitted to this stack. It replaces the phases, the analysts, the plan gates and the three parallel checks with a product checker that were here before.

Principles:

- **Issues are the only list of work.** A bug found on the way becomes an issue, never a note in a file.
- **Thin orchestrator, small contexts.** The orchestrator plans, splits and dispatches. Agents get paths, not pasted text, and leave short handoffs on disk.
- **Small tasks.** One to three files, one responsibility, one fast `Verify:` command.
- **Test what you touch while building; check the whole once, before the merge.**
- **A screen is checked in a real browser** at 390 and 1440 px, in Ukrainian and English, before it reaches `main`.

```mermaid
flowchart TD
  I[0. Issue: in progress] --> S[1. Scout, then spec and tasks]
  S --> F{Full lane?}
  F -->|yes| SR[Spec review]
  SR --> D
  F -->|no| D[2. Develop, task by task]
  D --> B[3. Code review and tester, at once, on one commit]
  B -->|findings| X[One fix pass, then re-check of the fixes]
  X --> B
  B -->|clean| V[4. Gate before the merge: browser, API, guards]
  V -->|fail| Y[Fix, then only what failed]
  Y --> V
  V -->|pass| M[5. Docs, pull request, merge, issue closed]
```

## Issues

- One issue is one story or one bug: what happens now, what is needed, `Done when`. Labels: `bug` or `enhancement`, an area (`frontend`, `backend`, `infra`, `design`, `accessibility`), a priority. `owner` marks what only the owner can do. The milestone says when: before the first deploy, first deploy, later.
- Look for an existing issue before opening one.
- Taking an issue puts `in progress` on it. The pull request says `Closes #n`, so the merge closes it.
- The repository is public. No personal data, account details, addresses or values of settings. A hole that is still open goes to the owner, not into an issue; the issue for its fix says only what gets stricter.

## Models and roles

| Tier | Claude Code | Gemini | Roles |
| --- | --- | --- | --- |
| 1, strong | Opus | pro | orchestrator (writes no production code), verifier before the merge |
| 2, middle | Sonnet | flash | developer, code reviewer, tester, spec reviewer |
| 3, fast | Haiku | flash lite | scout, mechanical tasks (translations, types, docs, lint) |

The roles are in `.claude/agents/pipeline-*.md`. An agent tool without support for these files starts a subagent with the role's file as its instructions. If a tier is missing, ask the owner; never swap models silently.

**In the cloud** (owner, 2026-12-26: present is built in the cloud only) tiers 2 and 3 are not offered, so the strong model takes every role. To keep that affordable: no separate scout when the issue already names its files, one developer takes all tasks of a story in one go, and the orchestrator itself makes fixes of a few lines that a check has named. Reviewer, tester and verifier are always fresh agents; nobody approves their own work.

## Lanes

| Lane | What | Planning | Check | Gate before the merge |
| --- | --- | --- | --- | --- |
| **Full** | `access`, claims, pools, draws, migrations, sign-in, deletion and merging of accounts | scout, `spec.md`, `tasks.md`, one spec review | reviewer and tester | browser, API, `surprise.test` and the access matrix |
| **Standard** | an ordinary story or bug | the issue is the spec; `tasks.md`, and `spec.md` only for what the issue leaves open | reviewer and tester | browser (if a screen changed), API, guards of the area |
| **Light** | docs, CI, tooling | none, or `tasks.md` | reviewer, or the machine checks alone for docs | machine checks |

Small bugs of one area may share one pull request that closes them all.

## Stages

**0. Take the issue.** Branch `feat/<slug>` or `fix/<slug>` from `main` in a worktree of its own; label `in progress`.

**1. Plan.** The scout writes `handoff/context.md`. The orchestrator writes `tasks.md` and, where needed, `spec.md` with concrete browser and API scenarios. Design and product questions that the owner has delegated are decided here and written into `docs/PRODUCT.md`.

**2. Develop.** A failing test first, then the code, then the task's `Verify:`. One commit per task, one short report.

**3. Check the batch.** Once the machine checks are green, the reviewer and the tester read the same commit at the same time. All findings are fixed in one pass; only who reported a blocking one looks again, and only at the fix.

**4. Gate before the merge.** The verifier walks every scenario as a person would: empty, filled, changed, reloaded, refused; on 390 and 1440 px; in both languages and both themes; with the console and the network clean; looking at pictures, not only at the DOM. Then the touched routes: wrong input, other people's ids, a guest. Then the guards of the lane.
On a computer this happens in a real browser against the local stack. In the cloud no browser can be installed, so the Playwright suite in CI walks the scenarios (each one needs a test there, with axe and a picture of each new state), the verifier reads those tests and their results against the scenarios, and the pull request says plainly that nobody looked at the pictures.

**5. Close.** Change the docs that the work made untrue, delete `specs/<slug>/`, open the pull request with a short summary of stage 4. The orchestrator squash-merges it itself when the checks above passed, CI is green on the head and no question to the owner is open. CI is free here, and it is the only place where the browser tests run, so unlike in Family Finance a green CI is required. Then the issue is closed and the worktree removed.

Deploys, accounts, paid things and anything that cannot be undone wait for the owner.

## Verdicts

- **Blocking** (`blocker`, `major`): a broken journey, a leaked surprise or a broken access rule, lost input or data, a missing criterion, an error in the console, a screen that overflows or is cut off, a broken rule of `AGENTS.md`.
- **Not blocking** (`minor`, `nit`): fixed in the same pass, no extra round.
- **Rare**: an unlikely chain of conditions that leaks nothing and loses nothing: a line under "Known limits" of `ARCHITECTURE.md`, or an issue.

After a second failed re-check the task is split or rewritten; if that stalls too, ask the owner.

How a task, a handoff and a check look: [AGENT_TASK_PROTOCOL.md](AGENT_TASK_PROTOCOL.md).
