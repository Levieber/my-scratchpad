---
name: ship-change
description: Plan, build, verify, walk through, and ship a change (from a GitHub issue or direct PR). Use when asked to build, fix, or implement a change.
---

# Implement a change

1. **Scope & plan:** skip issue lookup for small/direct PRs. Otherwise take the named issue or run `issue-order -n` (`.github/issue-order.toml`: `ready`, not `in progress`/`needs-decision`/`blocked`; `bug` → milestone prefix → `P1`–`P3` → series `build order:` → lowest #) and add `in progress`. Load [risky-change](../risky-change/SKILL.md) immediately for risky areas. Pause once with a short plan for non-trivial work (files, contract, ≤400 LOC/PR slice, `gh stack` if partial merge would break `main`).
2. **Worktree & build:** `git worktree add .worktrees/<branch> -b <branch> origin/main && bun install` (or branch from `<lower-branch>` when stacking); never push `main`. Write failing tests first; for stateful/algebraic modules add `law()` tests (invariants, transitions, reachable `states` with `PROPERTY_STATS=1`, rejection paths against real store/API — no duplicate modeling library; `docs/architecture.md`). Keep minimal, API-first; update invalidated docs/skills.
3. **Verify:** `bun run test:unit && bun run lint` + touched `bun test test/e2e/<file>` (no retrying flakes). PWA changes: [design-audit](../design-audit/SKILL.md) + [screenshots](../screenshots/SKILL.md) (`screenshots:busy` for major views; batch README gallery separately). Risky changes: [risky-change](../risky-change/SKILL.md) backup + multi-account rehearsal + `## Risk`.
4. **Review, walkthrough & PR:** non-trivial PRs run [code-review](../code-review/SKILL.md) (+ [simplify](../simplify/SKILL.md) if busy), then walk through key files before opening/merging. Title: `<type>(<scope>): <lower case, no period>` (changelog line; never bump `package.json`). Body (`.github/PULL_REQUEST_TEMPLATE.md`): optional `Closes #<n>`, summary, `## Done when`, `## Walkthrough`, `## Needs a decision` (`none`), conditional `## Risk`/`## Screenshots`. Stacks: `gh stack link <lower-pr> <this-pr>`. For breaking/upgrade changes, add `## Release note` with `BEGIN_COMMIT_OVERRIDE`/`END_COMMIT_OVERRIDE` + `BREAKING CHANGE: …`, and always state whether it's a good point to merge the release PR (`docs/releases.md`).
5. **Merge & verify:** auto-merge OFF by default; `gh pr merge --auto --squash` only for tiny chores/deps/docs (never risky, UI, `## A better way?`, or open `## Needs a decision`). Merge stacks together. After merge, confirm `GET /api/health` → `200` with merged short SHA.

**Blocked or better approach?** Push draft PR with options, swap `in progress` for `needs-decision` (or `blocked`), and wait.
