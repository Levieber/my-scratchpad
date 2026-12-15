# Implementing an issue

How an issue becomes a commit on `main`, the same for a person and for an agent: one issue, one branch, one pull request, squashed into one commit. Merging to `main` deploys to Railway. Writing an issue is [issues.md](issues.md); a change that could lose data or break the deploy also follows [risky-changes.md](risky-changes.md).

## Labels

What an issue's labels say about whether it can be taken:

| Label                   | Means                                                                                                                                                                                                                         |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ready`                 | Nothing is left to decide: anyone may take it.                                                                                                                                                                                |
| `in progress`           | Someone has taken it. Don't start it too.                                                                                                                                                                                     |
| `needs-decision`        | A choice is open; the maintainer answers in the issue or its draft pull request. Not takeable until it's removed.                                                                                                             |
| `blocked`               | Waits on something no open issue here tracks: access nobody working on it has, or a release outside the repo. Waiting on another issue is a series line instead ([issues.md](issues.md#shape)), which the pick order follows. |
| `P1`, `P2`, `P3`        | Priority within a milestone: `P1` first. An issue without one comes after those with one.                                                                                                                                     |
| `enhancement`, `bug`, … | The kind of work, not whether it can be taken.                                                                                                                                                                                |

## Picking the next one

The next issue is the open one labelled `ready`, without `in progress`, `needs-decision` or `blocked`, taken in this order:

1. A `bug`, before anything else.
2. The milestone, by the number its title starts with (`1 · …` first); an issue without one comes after those with one.
3. The priority.
4. The build order of its series, then the lowest number.

Build order beats all of these. An issue waits for the open issues before it in every series it is in (one `build order:` line each), whatever their label, milestone or priority: those are taken first, and an issue that waits for one nobody can take yet (`in progress`, `needs-decision`) can't be taken either. Once an issue it waits for has a pull request, it can be stacked on it instead ([Stacked pull requests](#stacked-pull-requests)).

`.github/issue-order.toml` holds the same rule for [`issue-order`](https://github.com/Levieber/dotfiles#issue-order), which applies it; change both together.

```sh
issue-order       # the takeable issues in order (-a adds the skipped ones and why)
issue-order -n    # only the next one's number
```

Without `issue-order`, list the takeable ones and order them by hand:

```sh
gh issue list --label ready --search '-label:"in progress" -label:needs-decision -label:blocked' --json number,title,labels,body
```

Taking it: add `in progress` (`gh issue edit <n> --add-label "in progress"`) before anything else, so nobody else starts it.

## Steps

1. **Branch** `issue-<n>-<short-slug>` from the latest `origin/main`, in the checkout or in a worktree of its own (`git worktree add .worktrees/issue-<n>-<slug> -b issue-<n>-<slug> origin/main`, then `bun install` there), which leaves the checkout and its dev server alone. An issue that builds on one whose pull request isn't merged yet branches from that pull request's branch instead ([Stacked pull requests](#stacked-pull-requests)).
2. **Read the issue.** Done when is the contract, Decisions are not reopened by whoever builds it (a better way found while building is reported instead: [When building finds a better way](#when-building-finds-a-better-way)), a Prototype shows the intended screen (layout and content, not pixels). If it is a risky change, read [risky-changes.md](risky-changes.md) now.
3. **Tests first.** Each done criterion becomes a test (unit, API in `test/server/`, browser in `test/e2e/`): watch it fail, then implement until it passes. A criterion that can't be tested is said so in the pull request. A module with promises that must hold for any input gets laws too ([Laws](#laws-property-tests)).
4. **Docs move with the code.** Update the docs and skills the change makes wrong, on the same branch.
5. **Check** with the narrowest command that covers the change: `bun test <file>` for the files of the area, `bun run test:changed` between edits, then `bun run test:unit` and `bun run lint` before opening a pull request. The whole browser suite is CI's job: run it locally only to reproduce a CI failure.
   - A flaky test is a bug: fix it at its cause or file an issue — never retry it (`test/no-retries.test.ts` forbids retry options and flags).
   - The non-e2e coverage floor (`scripts/check-coverage.ts`, enforced in CI) only goes up. A pull request that lowers it explains why in its description.
6. **Review** the branch's diff, first for bugs, then for reuse and quality. Use the agent's review commands where it has them (in Claude Code, `/code-review high --fix`, then `/simplify`); otherwise read the diff for both. Keep the real fixes, checking each with the narrow commands above, then `bun run test:unit` and `bun run lint` once all review fixes are in. Note what the review changed for the description.
7. **Audit** a change to what the PWA shows before asking for review: go through [Auditing a screen](design-system.md#auditing-a-screen) yourself, every cause under "Where layouts break", at every size and in a busy workspace, and fix what it finds on this branch. The description lists what was checked under `## Design audit`, so the maintainer's review isn't where the layout problems are found.
   **Screenshots** for anything the PWA shows differently ([screenshots.md](screenshots.md)), after looking at it at every screen size, from the smallest phone to a large monitor ([design-system.md](design-system.md#screen-sizes)). A change to the navigation, a list, a toolbar, a layout, a header or Home is also looked at in a busy workspace: `bun run screenshots:busy`, with the shots that show the change in the description ([screenshots.md](screenshots.md#a-busy-workspace)). A change to something the README pictures rebuilds them, on the same branch, whether or not the issue says so ([screenshots.md](screenshots.md#the-readmes)).
8. **Pull request**, titled and written as below.
9. **Merge** with squash once CI passes: `gh pr merge --auto --squash` turns that on. Four exceptions, which the maintainer reviews and merges: a risky change; a pull request reporting a better way than the issue's ([below](#when-building-finds-a-better-way)); a pull request that changes what the PWA shows, since the result can differ from the prototype or be built another way than the maintainer pictured: its screenshots are what they judge; and a pull request with anything under `## Needs a decision`. The maintainer answers those on the same branch, so they don't become another pull request. Nobody pushes `main`.
   **A fix to a screen** goes into the open pull request that built it, or into the pull request it is stacked on, rather than a pull request of its own. Once that is merged, a fix pull request is fine, and carries its own screenshots and `## Design audit`.
10. **After the merge**: `GET /api/health` answers 200 with `version` the merged commit (its first seven characters; Railway deploys a minute or two after the merge), and the done criteria are ticked in the issue (it closes itself through `Closes #<n>`). If the deploy is unhealthy, open a pull request reverting the commit (`git revert <sha>`) at once.

## Laws (property tests)

A module that makes promises for every input or history, not only the ones an example test thought of, gets **laws** as well as examples: stateful code like the outbox (`src/web/lib/outbox.ts`), or a pure function with algebra or a round trip, like a merge or a parser. How to write one is in [architecture.md](architecture.md#tooling).

**Bugs are fixed law-first.** A bug in a module with laws gets a law, a constructed input or a fixed seed that fails on it before the fix, in the same pull request. A law that changes because the behaviour did says why in the pull request.

## The pull request

Its title becomes the squashed commit's title on `main`, so it follows [Conventional Commits](https://www.conventionalcommits.org):

```text
<type>(<scope>): <what it does, lower case, no period>
```

- **type**: `feat` (something a person can do that they couldn't), `fix`, `refactor`, `perf`, `test`, `docs`, `build`, `ci`, `chore`.
- **scope**: the area, named after its folder where there is one (`web`, `server`, `cli`, `mcp`, `shared`), or `deploy`, `deps`, `e2e`; left out when the change spans several.
- The title is also the line the changelog shows for `feat`, `fix` and `perf` ([releases.md](releases.md)): write it for the person who will read it there, and name the part in the scope.
- Never change the version in `package.json` in a pull request: the release pull request does it ([releases.md](releases.md#changing-the-version)).
- GitHub appends ` (#<pr>)` when it squashes: `feat(web): due dates on rows and cards (#52)`.

Its description becomes the commit's body:

```markdown
Closes #<issue>

<What changed and why, for someone reading `git log` a year from now.>

## Done when

- [x] <each criterion from the issue, ticked, or left open with the reason>

## Needs a decision

<what only the maintainer can settle, each with a recommendation: a bug or behaviour seen in another part (fix it on this branch, or file an issue?), a possible next step, a choice left open. "none" lets it auto-merge>

## Notes

<what a reviewer would ask and has been decided: a choice taken while building and why, a known limit that belongs to the design, what the review fixed>

## Design audit

<for a change to what the PWA shows: the causes in design-system.md "Auditing a screen" checked, at which sizes, busy workspace included; otherwise "none">

## Tooling

- Check times (local and CI): ...
- Flaky tests met: <name — fixed or filed, or "none">
- Type / lint findings: <what caught a real bug vs what only got in the way, or "none">
- Setup / loop friction: <anything slow, confusing or missing, or "none">

## Screenshots

<tables from `bun run pr:assets`, for what the PWA shows; last, so the text above isn't buried between pictures>
```

`.github/PULL_REQUEST_TEMPLATE.md` holds this skeleton. A decision already taken (in the issue, in this conversation, by how a component works) is a note, not a question. Every pull request includes `## Tooling`. Any problem reported there gets its own issue ([issues.md](issues.md)), linked from the section.

## Stacked pull requests

A series is built in order, and an earlier issue's pull request may still be open when the next one starts: CI is running, or it is a risky change waiting for the maintainer. Rather than wait, or branch from `main` and conflict with it later, the next issue is stacked on it with GitHub's [stacked pull requests](https://docs.github.com/en/pull-requests/get-started/about-stacked-prs) (public preview; `gh extension install github/gh-stack` once):

1. Branch from the open pull request's branch: `git worktree add .worktrees/issue-<n>-<slug> -b issue-<n>-<slug> <its branch>`.
2. Open the pull request against it (`gh pr create --base <its branch>`), saying in the description what it is stacked on. Each pull request shows only its own diff, gets its own review, and runs CI (`ci.yml` runs on every pull request, whatever its base).
3. Link them, bottom first: `gh stack link <lower pr> <this pr>` makes the stack; `gh stack link <stack number> <this pr>` adds to the top of one. It needs no local tracking, so it works with worktrees.

Merging goes from the bottom up. Merging a pull request in a stack also merges every one below it, and those above are retargeted to `main` and rebased by GitHub. `gh pr merge --auto` isn't documented for stacks, so auto-merge is turned on for a pull request only once its base is `main`, after the ones below it have merged. A risky change in a stack is still the maintainer's to merge, and everything above it waits for it. If GitHub can't rebase one above (a conflict), rebase its branch on `main` yourself and push with `--force-with-lease`.

## When building finds a better way

Building an issue, or reviewing its diff, can show a better way to do something than the one the issue describes: a Decision with a cost nobody saw when it was written, or a simpler design that meets the same Done when. Whoever builds it doesn't choose between them alone; the maintainer does:

1. **Build what the issue says**, so the pull request is ready to merge as is.
2. **Report the other way** in the pull request, under `## A better way?` before `## Notes`: what the issue says, what was found and how (a review finding, a measurement, a test), the benefit and cost of each way, and which one is recommended and why.
3. **Don't turn on auto-merge.** On the issue, replace `in progress` with `needs-decision` and comment with a link to that section.
4. **The maintainer decides**: merge the issue's way as it is, or ask for the other way on the same branch, which then also updates the issue's Decision so the issue and the code agree.

A different way to write code that keeps what the issue says (a helper, a name, a structure) isn't this: that's the builder's to choose.

## When work can't go on

When the issue leaves a choice open that changes what the person gets, a decision in it can't be built as written, a migration would have to remove or rewrite data, the work needs access the taker doesn't have, or the same CI failure survives three fixes:

1. Push what exists and open it as a **draft pull request** (`gh pr create --draft`), so the work isn't lost.
2. In it, say what is done, what blocks, and the options seen, so the maintainer can answer in one reply.
3. On the issue, replace `in progress` with `needs-decision` (a choice) or `blocked` (access), and link the draft. Work that turns out to need another issue first doesn't get `blocked`: put that issue before it in a series line and remove `in progress`.

Whoever takes it up after the answer continues from the draft pull request.
