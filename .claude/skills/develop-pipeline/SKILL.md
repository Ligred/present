---
name: develop-pipeline
description: "Build any feature, fix or change of present: take a GitHub issue, plan small tasks, develop, review and test at once, verify in a browser, merge. Use for every change to this repository."
argument-hint: "<issue number, or what to build or fix>"
---

# develop-pipeline

The task: `$ARGUMENTS`. The rules are in `docs/DEVELOPMENT_PIPELINE.md`, the formats in `docs/AGENT_TASK_PROTOCOL.md`. Read the first once; do not repeat either in a prompt.

1. **Issue.** Find it or open it (one story or one bug). Label it `in progress`. Choose the lane by risk.
2. **Worktree.** `git worktree add ../present-<slug> -b feat/<slug> origin/main`.
3. **Plan.** `pipeline-scout` writes the map unless the issue names the files. You write `specs/<slug>/tasks.md`, and `spec.md` only for what the issue leaves open. Full lane: `pipeline-spec-reviewer` once.
4. **Develop.** One `pipeline-developer` per task (`pipeline-scout` for `[T3]`); in the cloud one developer for the whole story.
5. **Check.** When the machine checks are green, `pipeline-code-reviewer` and `pipeline-tester` at once on the same commit. One fix pass, one re-check of the fixes.
6. **Gate.** `pipeline-verifier` on the running app, or on the browser tests of CI in the cloud.
7. **Close.** Docs, delete `specs/<slug>/`, pull request with `Closes #n`, merge when green, remove the worktree.

You plan, route and decide; you write no production code. Pass paths, never file contents. Ask the owner only for what is theirs: accounts, deploys, money, what cannot be undone, a change of what the product is.
