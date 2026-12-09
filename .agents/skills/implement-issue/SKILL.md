---
name: implement-issue
description: Take a my-scratchpad GitHub issue from branch to merged pull request - claim it, tests first, review, screenshots, a Conventional Commits title, squash merge, or a draft PR when blocked. Use when the user asks to implement, build, fix or work on an issue (by number or the next ready one).
---

# Implement an issue

The detail is in `docs/implementing.md`. Update it in the same change when something here moves.

1. **Pick**: the issue the user named, else the next one labelled `ready` without `in progress`, `needs-decision` or `blocked`: highest priority (`P1` → `P3` → none), then its series' build order, then the lowest number. Build order beats priority: an issue waits for the open issues before it in every series it's in, which are taken first, and isn't takeable while one of them is `in progress` or `needs-decision` (unless you stack on its PR, below). `issue-order -n` prints it (the rule is in `.github/issue-order.toml`); without `issue-order`, apply the rule to `gh issue list` by hand.
2. **Claim** it: `gh issue edit <n> --add-label "in progress"`.
3. **Ask where**: a worktree (`.worktrees/issue-<n>-<slug>`, then `bun install`) or a branch in the checkout. Either way `issue-<n>-<slug>` from the latest `origin/main`, or, when it builds on an issue whose pull request is still open, from that branch: a **stacked pull request** (below).
4. **Read** `gh issue view <n>`: Done when is the contract, Decisions aren't reopened by you (a better way found while building is reported: **Better way**, below), a Prototype is layout and content, not pixels. If it touches migrations, stored data, deletes, the export, access or the deploy, load the `risky-change` skill now.
5. **Tests first** for each criterion (unit, `test/server/`, `test/e2e/`); see them fail, then implement. Load the `architecture` skill for the code. A module whose promises must hold for any input (stateful like the outbox, or a merge or parser) gets **laws** too: `law()` from `test/laws.ts` (`docs/architecture.md`, Tooling). A bug there is fixed law-first: the failing law, constructed input or seed before the fix.
6. **Docs and skills** the change makes wrong, on the same branch.
7. `bun test && bun run lint && bun run typecheck` (`bun run test:unit` for the quick local loop without `test/e2e/`, `bun run test:e2e` for browser tests only). A flaky test is fixed or filed, never retried; the non-e2e coverage floor (`scripts/check-coverage.ts`) only goes up (a PR lowering it explains why).
8. **Review** the diff for bugs, then for reuse and quality, with the agent's review commands if it has them (in Claude Code, `/code-review high --fix`, then `/simplify`); keep the real fixes, check again.
9. **Screenshots** for what the PWA shows differently (the `screenshots` skill).
10. **Pull request**: title `<type>(<scope>): <summary>` (types `feat fix refactor perf test docs build ci chore`; scope a `src/` folder like `web`, `server`, `cli`, `mcp`, `shared`, or `deploy`, `deps`, `e2e`; none if it spans several). Body: `Closes #<n>`, what changed and why, `## Done when` ticked (or why not), `## Screenshots`, `## Notes` (decisions taken, limits, what the review fixed), `## Tooling` (check times locally and in CI, flaky tests met with fixed/filed, type or lint findings that caught a real bug vs got in the way, setup friction; any problem gets its own issue via `create-issue`, linked from the section).
11. **Merge**: `gh pr merge --auto --squash`, except a risky change or a reported better way (the user merges it). Never push `main`, never merge by hand. CI red: fix on the branch.
12. **After the merge**: `GET /api/health` is 200 with `version` the merged commit, and the issue's criteria are ticked; an unhealthy deploy gets a revert PR at once.

**Better way** (building or the review shows a better way than a Decision or design the issue describes; not a mere code-structure choice, which is yours): build the issue's way, then report the other in the PR under `## A better way?` (what the issue says, what was found and how, the benefit and cost of each, your recommendation); no auto-merge; on the issue, swap `in progress` for `needs-decision` and link it. The user merges as is, or asks for the other way on the branch and the issue's Decision is updated.

**Blocked** (an open choice that changes what the person gets, a decision that can't be built as written, a migration that would remove or rewrite data, missing access, the same CI failure after three fixes): push what exists as a draft PR (`gh pr create --draft`) saying what's done, what blocks and the options; on the issue, swap `in progress` for `needs-decision` (a choice) or `blocked` (access) and link the draft. Needing another issue first isn't `blocked`: put it before this one in a series line and remove `in progress`.

**Stacked** (an issue built on an open pull request, such as the next in a series, or one above a risky change): branch from that pull request's branch, `gh pr create --base <its branch>`, then `gh stack link <lower pr> <this pr>` (or `gh stack link <stack number> <this pr>`; needs `gh extension install github/gh-stack`). Merging one merges everything below it; those above retarget to `main`. Turn on `--auto` only once its base is `main`; a risky one below is merged by the maintainer first.
