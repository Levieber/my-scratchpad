---
name: implement-issue
description: Take a my-scratchpad GitHub issue from branch to merged pull request — claim it, tests first, checks, review, design audit, screenshots, Conventional Commits title, squash merge, or draft PR when blocked. Use when the user asks to implement, build, fix or work on an issue (by number or the next ready one).
---

# Implement an issue

How an issue becomes one squashed commit on `main` (which deploys to Railway). Follow these steps in order; do not skip a step or bypass a merge gate.

## Issue labels

| Label                   | Meaning                                                                                                                            |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `ready`                 | Nothing is left to decide; anyone may take it.                                                                                     |
| `in progress`           | Someone has taken it; do not start it too.                                                                                         |
| `needs-decision`        | An open choice awaits the maintainer in the issue or draft PR; not takeable until removed.                                         |
| `blocked`               | Waits on something no open issue here tracks (access, upstream release). Waiting on another repo issue uses a series line instead. |
| `P1`, `P2`, `P3`        | Priority within a milestone (`P1` first; unlabelled issues come last).                                                             |
| `enhancement`, `bug`, … | Kind of work, not readiness.                                                                                                       |

`.github/workflows/issue-labels.yml` automatically removes `ready`, `in progress`, `needs-decision`, and `blocked` whenever an issue closes, so no manual label cleanup is needed after merge.

## Steps

1. **Pick the issue (skip for direct or small follow-up PRs without an issue).**
   - For work without an issue, skip Steps 1–2 and omit `Closes #<n>` from the PR.
   - Use the issue number the user named, or run `issue-order -n` (`.github/issue-order.toml` holds the same rule; change both together).
   - Without `issue-order`, run:
     ```sh
     gh issue list --label ready --search '-label:"in progress" -label:needs-decision -label:blocked' --json number,title,labels,body
     ```
     and pick in order: `bug` first → milestone number prefix (`1 · …`, none last) → priority (`P1` → `P3` → none) → series `build order:` → lowest number.
   - **Series build order beats everything**: an issue waits for open issues before it in every `build order:` line, whatever their label, milestone, or priority (unless stacked on its open PR, see Stacked PRs below).

2. **Claim before starting.**
   - Run `gh issue edit <n> --add-label "in progress"` immediately so nobody else starts it.

3. **Create the branch.**
   - Default to a worktree (`git worktree add .worktrees/issue-<n>-<slug> -b issue-<n>-<slug> origin/main`, then `bun install`) so the main checkout and `bun run dev` stay untouched; use a checkout branch only when the user asks.
   - Branch `issue-<n>-<short-slug>` from the latest `origin/main` (or from the lower PR's branch when stacking). **Never commit or push directly to `main`.**

4. **Read the issue and load needed skills.**
   - Run `gh issue view <n>`.
   - `Done when` is the contract. `Decisions` are not reopened by you (see **Better way** below). `Prototype` shows layout and content, not pixel-perfect specs.
   - Load companion skills before coding:
     - `architecture` for any code change.
     - `risky-change` **immediately** if it touches migrations, stored data shapes, deletes/trash/import/merge, export archive, token/share/OAuth access, behavior reading existing data, `Dockerfile`, `.railway/`, `scripts/start.sh`, `src/config/`, `src/services.ts`, or backups.
     - `design` and `design-components` for any PWA UI change.
     - `prototype` if the issue still needs approved UI sketches before building.

   - **Design checkpoint (non-trivial work):** pause once before editing code and align briefly with the maintainer on the files to touch, the data shape/contract, and a slice plan aiming for **≤400 LOC per PR**. If a multi-part feature shouldn't leave production in a half-state, plan it as stacked PRs (`gh stack`) to merge together once reviewed. Once agreed, build that slice end-to-end.

5. **Write tests first, then implement.**
   - Turn each `Done when` criterion into a failing test first (unit, `test/server/`, `test/e2e/`), watch it fail, then implement until it passes. Note any untestable criterion in the PR.
   - **Laws (property tests)**: stateful modules (like `src/web/lib/outbox.ts`) or pure functions with invariants/round-trips (merges, parsers) get `law()` tests (`test/laws.ts`). Bugs in modules with laws are fixed **law-first** (a failing law, constructed input, or fixed seed before the fix; explain any changed law in the PR).

6. **Update docs and skills on the same branch.**
   - Update every doc in `docs/` and skill in `.agents/skills/` that the change makes wrong, on this branch.

7. **Run local checks.**
   - Fast loop while editing: `bun test <file>` or `bun run test:changed`.
   - Before opening the PR: run `bun run test:unit && bun run lint` plus targeted `bun test test/e2e/<file>` for touched browser areas. (The whole browser suite runs in CI; run `bun run test:e2e` locally only to reproduce a CI failure.)
   - **Never retry a flaky test** (`test/no-retries.test.ts` forbids retries): fix its root cause or file an issue. A failing browser test prints where its pages were and what they logged above its error; its screenshot, accessibility tree and trace are in the run's `e2e-failures-*` artifacts (locally, the folder the log names; set `E2E_TRACE=1` for a trace).
   - Non-e2e coverage floor (`scripts/check-coverage.ts`, enforced in CI) only goes up; explain in the PR if lowered.

8. **Review and walk through the diff.**
   - Review the full branch diff first for bugs, then for reuse and quality. Run the agent's review commands if available (e.g. `/code-review high --fix`, then `/simplify`).
   - Keep real fixes, re-run `bun run test:unit && bun run lint`, and record what the review fixed for `## Notes`.
   - For non-trivial PRs, walk through the diff and key files with the maintainer **before** opening or merging the PR, so the human owns and understands the code instead of skimming a summary.

9. **Audit UI and capture screenshots (if the PWA changed).**
   - Load `design-audit`: for layout, navigation, list, toolbar, header, Home, or other major UI PRs, run the full audit (sizes 320→2560 px, light & dark, busy workspace, all 8 layout-break causes, a11y patterns/names/contrast). For small visual tweaks, verify the affected view and sizes. Fix findings on this branch with geometry tests first.
   - Load `screenshots`: run a scenario (`scripts/screenshots.ts`), run `bun run screenshots:busy` when touching navigation, lists, toolbars, layouts, headers, or Home, **open every PNG to inspect it**, and upload with `bun run pr:assets <png>...`.
   - Skip rebuilding the README's gallery (`docs/images/`) during feature PRs; rebuild it occasionally in a batched PR instead.

10. **Open the pull request.**
    - **Title** (becomes the squashed commit on `main` and the changelog line for `feat`/`fix`/`perf`, [docs/releases.md](../../../docs/releases.md)):
      `<type>(<scope>): <what it does, lower case, no period>`
      - Types: `feat`, `fix`, `refactor`, `perf`, `test`, `docs`, `build`, `ci`, `chore` (append `!` for breaking changes).
      - Scopes: `web`, `server`, `cli`, `mcp`, `shared`, `deploy`, `deps`, `e2e` (omit if spanning several).
      - **Never** change the version in `package.json` (the release PR owns it).
    - **Body** (skeleton in `.github/PULL_REQUEST_TEMPLATE.md`), keeping these headings:
      - `Closes #<n>` (omit when there is no issue) and a concise summary for someone reading `git log` a year from now.
      - `## Done when` — every criterion from the issue or request ticked (or left open with reason).
      - `## Walkthrough` — for non-trivial PRs, the 3–6 key files, data shapes, or decisions to read first so review stays fast. Delete if the diff is tiny.
      - `## Needs a decision` — open items only the maintainer can settle, each with a recommendation; write `none` if none (a decision already settled is a note, not a question).
      - `## Notes` — decisions taken while building and why, known design limits, what the review fixed, and whether to merge the release PR once this lands ([docs/releases.md](../../../docs/releases.md#when-to-cut-a-release)) — never merge or auto-merge the release PR yourself.
      - `## Design audit` — causes checked from `design-audit`, sizes verified, busy workspace status; or `none`.
      - `## Risk` — required if `risky-change` applies.
      - `## Release note` — only when readers of the changelog must be told more than the title says (upgrade steps, a breaking change): the commit override block of [docs/releases.md](../../../docs/releases.md#release-notes-beyond-the-title). Delete the section otherwise.
      - `## Tooling` — optional (delete if nothing noteworthy): check times (local and CI), flaky tests met, type/lint findings (real bug vs noise), or setup/loop friction (note it here or fix it in a small follow-up PR; only file an issue if it needs investigation or a plan).
      - `## Screenshots` — tables from `bun run pr:assets` placed **last**; or `none`.

11. **Merge gate.**
    - **Keep auto-merge OFF by default for non-trivial PRs** so the maintainer walks through and merges.
    - Enable squash auto-merge (`gh pr merge --auto --squash`) **only** for tiny chores, dependency bumps, or docs PRs — and never if any of these four apply:
      1. It is a **risky change** (`risky-change`).
      2. It changes **what the PWA shows** (maintainer judges the screenshots).
      3. It reports **a better way** (`## A better way?`).
      4. It has anything other than `none` under `## Needs a decision`.
    - Never push `main`. Fix red CI on the branch.
    - A fix to an unmerged screen goes into the open PR that built it (or its base in a stack), not a separate PR. Once merged, a follow-up fix PR carries its own screenshots and `## Design audit`.

12. **Verify after merge.**
    - Check `GET /api/health` answers `200` with `version` matching the merged commit's first 7 chars (Railway deploys ~1–2 min after merge).
    - Confirm the issue closed via `Closes #<n>` and its criteria are ticked.
    - If deploy is unhealthy, open a revert PR (`git revert <sha>`) immediately.

## Special protocols

- **Better way** (building or review reveals a better approach than an issue Decision or design — not a routine helper/name/structure choice, which is yours):
  1. Still build what the issue says so the PR is mergeable as-is.
  2. Add `## A better way?` before `## Notes`: what the issue says, what was found and how, benefit/cost of each, and your recommendation.
  3. Do **not** auto-merge; replace `in progress` with `needs-decision` on the issue and comment linking that section. If the maintainer picks the other way, update the issue's Decision on the same branch so issue and code agree.
- **Blocked** (open user-facing choice, impossible decision, destructive migration, missing access, or same CI failure after 3 fixes):
  1. Push current work and open a draft PR (`gh pr create --draft`) stating what is done, what blocks, and the options.
  2. On the issue, replace `in progress` with `needs-decision` (a choice) or `blocked` (external access) and link the draft PR. If it needs another repo issue first, put that issue before it in a series line and remove `in progress` instead of `blocked`.
- **Stacked PRs** (building on an open PR, or splitting a multi-part feature so production never sits in a half-state; requires `gh extension install github/gh-stack` once):
  1. Branch from that open PR's branch: `git worktree add .worktrees/issue-<n>-<slug> -b issue-<n>-<slug> <lower-branch>`.
  2. Open the PR against it (`gh pr create --base <lower-branch>`) and say what it is stacked on.
  3. Link bottom-first: `gh stack link <lower-pr> <this-pr>` (or `gh stack link <stack-number> <this-pr>`).
  4. Turn on `--auto` only after the base retargets to `main` (a risky PR below waits for the maintainer). For a feature that must not land half-done, hold merges until the full stack is reviewed and merge the stack together. If GitHub cannot rebase after a lower merge, rebase on `main` yourself and push with `--force-with-lease`.
