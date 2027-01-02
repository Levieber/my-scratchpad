---
name: ship-change
description: Take a change from a request to a merged pull request, or find why something is broken. Use when asked to build, fix, implement or ship something here, or to work on an issue. Also use to find why a bug happens or a test fails now and then, even with no fix asked. For something slow, use performance.
---

# Ship a change

Something is broken? Do "Find the cause" first. Asked only why, stop there and report.

**Keep a friction log from the start:** a line in a file outside the repository each time something gets in the way, when it happens. It goes in the pull request (step 4).

## 1. Agree on what to do

- **An issue:** read it with its comments, and label it `in progress`. **"The next issue":** `issue-order -n` picks it.
- **It could lose data, show it to another account, or break the deploy,** a new way to delete included: load `risky-change` now, before any code.
- **It adds or changes a screen, and its look is still open:** load `prototype` now.
- **Several decisions are the user's to make:** offer to go through them (`grill`).
- **It is more than a small change:** write a short plan and wait for a yes. Say what changes for people, the API's shape, the files, what has to come first, and whether it ends in pull requests, without how many.

## 2. Build it

1. **Take a worktree of its own:** `git worktree add .worktrees/<branch> -b <branch> origin/main`, or from the branch below in a stack. Run `bun install` there.
2. **Read what will be asked:** `bun run checklist <theme> --all` (`security`, `performance` or `screens`).
3. **Start from a test that fails.** For state that changes in many orders, or a parser, write a law too (`test/laws.ts`).
4. **Build the API first, then every client.** Load `architecture` when a file, a route or a capability is new, or when you split or join modules.
5. **While you build, run only the tests of what you touched,** or `bun run test:changed`. Give several browser files to one command, `bun test --parallel=4 test/e2e/<file> test/e2e/<file>`, since one after the other is slower.
6. **Keep it to what was asked.** Report what else you find. When it is worth fixing now, it goes apart (step 4).
7. **Change what describes it** on the same branch: load `writing-docs`.

## 3. Check it

1. **See it work** the way a person would, in the app, in `pad` or through an agent.
2. **Load `check-change`,** and do the whole of it before the pull request. For documentation or guidelines alone, load `writing-docs` and answer `bun run checklist` instead. For tests alone, answer `bun run checklist` and do only what `check-change` says about tests.
3. **Run everything once, when nothing is left to edit:** `bun run test:unit && bun run lint`, and then the browser tests of the area. Never run the two suites at the same time: each uses every core, and tests that are right run out of time. When `check-change` ended with this and nothing changed since, it is done. For documentation or guidelines alone, the checks that `writing-docs` names are enough. Keep the output in a file outside the repository and read the failures there. After a fix, run what failed first, then everything once more. A test that fails now and then is a bug: find the cause, and never retry it or give it longer.

## 4. Open the pull request

Push and open one only when asked to, or when working on an issue. A plan the user approved counts when it says that it ends in pull requests.

**Decide how many while you build,** even when an issue or a plan gives a number. As few as stay simple to review: what changes the same files for the same reason goes together, and what is right by itself goes apart. About 400 lines is where to look for a place to cut. Use a stack when merging only a part would leave `main` broken, and join it: `gh stack link <lowest> … <this>`.

**What you fix on the way** goes with the change only when the change can't be right without it. Otherwise it gets a branch from `main` and a pull request of its own.

**The title is the changelog's line:** `<type>(<scope>): <what changes, in lower case, no full stop>`. The type follows who notices, not the kind of file:

- `feat` or `fix` when someone who uses the app, `pad` or the API does, its documentation and `pad`'s help included; `perf` when it is only faster.
- `docs`, `test`, `ci`, `build`, `chore` or `refactor` when nobody does. These stay out of the changelog.
- `!` after it when someone's data, script or habit breaks.

**The description** follows `.github/PULL_REQUEST_TEMPLATE.md`, starts with `Closes #<n>` for an issue (`Part of #<n>` while some of it is left), and is for someone who wasn't here:

- What was wrong or missing, and what is different now, in two or three sentences.
- `## Done when`: each line ticked, or why it is open.
- `## Walkthrough`: what to read first, the choices that aren't obvious, the checklist's answers, what you ran, and what you did **not** try.
- `## Needs a decision`: the open choices, or "none".
- `## Friction log`: always there. One bullet for each thing that got in the way: what you were doing, what happened, what it cost, and a possible fix. It takes a correction by the user, a reviewer or CI, a command that failed twice, guidance that was wrong or missing, and a slow step. "Nothing" is an answer. Add what comes up after it is open.
- `## Risk` for a risky change, and `## Screenshots` when a screen changes.
- `## Notes`: whether this is a good point to cut a release, and wait while a series is under way. When it is, suggest a `retro` of the friction logs first. Never merge the release pull request, or change the version.

**When whoever updates has something to do,** add this, with the two marker words nowhere else in the description, and each line whole:

```
## Release note

BEGIN_COMMIT_OVERRIDE
feat(web)!: <the title again>

BREAKING CHANGE: <what changes for them, and what to do>
END_COMMIT_OVERRIDE
```

When nothing breaks, leave out the `!` and the `BREAKING CHANGE:` line, and write `upgrade: <what to do>` in its place.

**When a picture or a page shows it better than words,** load `capture`: its "Show it" says how to publish one and link it.

## 5. Merge it, and see it live

- The user merges, unless they said you may. Even then, never a risky change, one with an open decision, or half a stack.
- After a merge to `main`, `GET /api/health` answers 200 with the merged commit. If it doesn't, say so at once.

**Stuck, or found a better way?** Push a draft that shows the options, label the issue `needs-decision` (or `blocked`) in place of `in progress`, and wait.

## Find the cause

A theory read from the code, before the bug can be repeated, is the usual way to fix the wrong thing.

1. **Make one command that fails because of this bug,** and run it. It shows the symptom that was reported. Prefer a test (`bun test <file> -t "<name>"`), else `bun run pad` or `curl` on a server of your own, or `git bisect run <command>` when it used to work. For an error in production, start from its request id, or `bun run logs:summary --since=7d`. Keep tokens and the text of notes out of what you show.
2. **Make it quick, steady and small.** Fix the clock, the seed and the ports, and take away one thing at a time. When it fails only sometimes, make it fail more often (`--rerun-each=50`, or beside the whole suite) until a fix can be told from luck.
3. **List the likely causes,** each with a prediction: "if it is this, changing that makes it pass". Test one at a time.
4. **Say what the cause is, and show it:** turning it on and off turns the failure on and off. Asked only why, report this with the smallest fix, and take out what you added.
5. **To fix it,** turn the small case into a test that fails where a real caller comes in. Then fix, look for the same mistake elsewhere, and run the first command again. If no test can reach it, report that: the design is part of the problem.

**The cause is in a library or a tool, not in our code?** Load `dependencies` now.

**Can't repeat it?** Say what you tried and what would help. A guess isn't a fix.

_"Find the cause" is adapted from `diagnosing-bugs` in [mattpocock/skills](https://github.com/mattpocock/skills) (MIT, © 2026 Matt Pocock)._
