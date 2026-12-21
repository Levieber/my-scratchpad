---
name: ship-change
description: Plan, build, verify, walk through, and ship a change (from a GitHub issue or directly in a PR). Use when the user asks to build, fix, or implement a change.
---

# Implement a change

5 steps. CI enforces lint, types, coverage, architecture, and e2e — follow only what protects data, clarity, and your review time.

1. **Scope & plan.**
   - Direct/small follow-up PR? Skip issue lookup. Otherwise take the named issue, or run `issue-order -n` (order in `.github/issue-order.toml`: `ready`, not `in progress`/`needs-decision`/`blocked`; `bug` → milestone number prefix → `P1`–`P3` → series `build order:` → lowest number) and claim it (`gh issue edit <n> --add-label "in progress"`).
   - Load `risky-change` right away for migrations, deletes/imports/export, auth/shares/OAuth, behavior reading existing data, or deploy config.
   - For non-trivial work, pause once with a short plan (files to touch, data shape/contract, slice plan targeting **≤400 LOC/PR**). If a feature shouldn't land half-done on `main`, plan stacked PRs (`gh stack`).

2. **Worktree & build.**
   - Default to a worktree so the main checkout and `bun run dev` stay untouched: `git worktree add .worktrees/<branch> -b <branch> origin/main && bun install` (or branch from `<lower-branch>` when stacking). Never push `main`.
   - Write failing tests first. For stateful/algebraic modules, add `law()` tests stating invariants (every state), transitions (`before → command → after`), reachable `states` (`constructed` + `reach()`, check coverage with `PROPERTY_STATS=1`), and rejection-path tests against the real store/API — never duplicate server logic in an external modeling library (`docs/architecture.md`, Tooling). Keep changes minimal and API-first; update any doc/skill the change invalidates.

3. **Verify.**
   - Run `bun run test:unit && bun run lint`, plus targeted `bun test test/e2e/<file>` for touched browser areas. Never retry flaky tests.
   - If the PWA changed: check affected views/sizes (`design-audit` full pass for layout/nav/list/header changes) and attach PR screenshots (`scripts/screenshots.ts`, `bun run pr:assets`, `screenshots:busy` for major views). Batch README gallery (`docs/images/`) rebuilds separately.
   - If risky: run the all-account backup + multi-account rehearsal from `risky-change` and include `## Risk`.

4. **Review, walkthrough & PR.**
   - For non-trivial PRs, run `code-review` (and `simplify` if the diff feels busy), then walk through the diff and key files with the maintainer **before** opening or merging so they own the code.
   - Title: `<type>(<scope>): <lower case, no period>` (Conventional Commits — it becomes the changelog line; never bump `package.json`).
   - Body (from `.github/PULL_REQUEST_TEMPLATE.md`): optional `Closes #<n>`, summary, `## Done when`, `## Walkthrough` (key files), `## Needs a decision` (`none` if empty), plus `## Risk` / `## Screenshots` only when applicable. Link stacks bottom-first (`gh stack link <lower-pr> <this-pr>`).
   - **Release note & release PR timing** (`docs/releases.md`): for breaking changes or anything requiring upgrade steps, add a `## Release note` section containing a `BEGIN_COMMIT_OVERRIDE` / `END_COMMIT_OVERRIDE` block with `BREAKING CHANGE: <what changes and what to do>`. Always state in `## Release note` whether this is a good point to merge the release PR once it lands (or why to hold off, e.g., waiting for the rest of a stack).

5. **Merge & verify.**
   - Keep auto-merge **OFF** by default for non-trivial PRs. Use `gh pr merge --auto --squash` only for tiny chores, deps, or docs (never for risky changes, UI changes, `## A better way?`, or open `## Needs a decision`).
   - For a stack that must not land half-done, hold merges until all layers are reviewed and merge the stack together.
   - After merge, confirm `GET /api/health` returns `200` with the merged commit's short SHA.

**Blocked or found a better way?** Push a draft PR explaining the options, swap `in progress` for `needs-decision` (or `blocked` for external waits), and wait — don't guess or auto-merge.
