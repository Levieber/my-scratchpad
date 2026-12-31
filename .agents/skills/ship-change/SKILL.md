---
name: ship-change
description: Take a change from a request to a merged pull request, or find why something is broken. Use when asked to build, fix, implement or ship something here, or to work on an issue. Also use to find why a bug happens or a test fails now and then, even with no fix asked. For something slow, use performance.
---

# Ship a change

Something is broken? Do "Find the cause" first. Asked only why, stop there and report.

## 1. Agree on what to do

- **A small request:** go on. **An issue:** read it with its comments, and label it `in progress`. **"The next issue":** `issue-order -n` picks it. It takes `ready` ones that nobody is on and that wait for nothing: bugs first, then by milestone, priority, the order of their series, and the lowest number.
- **It could lose data, show it to another account, or break the deploy,** a new way to delete included: load `risky-change` now, before any code.
- **It adds or changes a screen, and its look is still open:** load `prototype` now, before any code of the screen. An issue labelled `ready` may still need this: the sketch is made when somebody starts on it.
- **Several decisions are the user's to make:** offer to go through them (`grill`).
- **It is more than a small change:** write a short plan and wait for a yes. Say what changes for people, the API's shape, the files, and what has to come first. Say whether it ends in pull requests, without how many.

## 2. Build it

1. **Take a worktree of its own:** `git worktree add .worktrees/<branch> -b <branch> origin/main`, or from the branch below in a stack. Run `bun install` there. Never push `main`: it deploys.
2. **Read the checks first:** `bun run checklist <theme> --all` (`security`, `performance` or `screens`) shows what this will be asked, so it is built right.
3. **Start from a test that fails.** For state that changes in many orders, or a parser, write a law too (`test/laws.ts`): what holds in every state, on every step, and what is refused, against the real code.
4. **Build the API first, then every client.** Load `architecture` when a file, a route or a capability is new, or when you split or join modules. A client that goes without has its reason in `contracts/clients.toml`.
5. **Keep it to what was asked.** Report what else you find instead of fixing it here. When it is worth fixing now, it goes apart (step 4).
6. **Change what describes it** on the same branch: load `writing-docs`.

## 3. Check it

1. **While you build, run only the tests of what you touched,** or `bun run test:changed`. Give several browser files to one command, `bun test --parallel=4 test/e2e/<file> test/e2e/<file>`, since one after the other is slower.
2. **See it work** the way a person would, in the app, in `pad` or through an agent.
3. **Load `check-change`** before you commit code, for its cleanup, and do the whole of it before the pull request. It isn't needed for docs or tests alone.
4. **Run everything once, when nothing is left to edit:** `bun run test:unit && bun run lint`, and the browser tests of the area. When `check-change` ended with this and nothing changed since, it is done. Keep the output in a file and read the failures from there, instead of running it again to see them. After a fix, run what failed and the tests of what the fix touched, then everything once more. A test that fails now and then is a bug: find the cause, and never retry it or give it longer.

## 4. Open the pull request

Push and open one only when asked to, or when working on an issue. A plan the user approved counts when it says that it ends in pull requests.

**Decide how many while you build,** from what is done and what is left, even when an issue or a plan gives a number. As few as stay simple to review: what changes the same files for the same reason goes together, and what is right by itself and reviewed in another way goes apart. About 400 lines each is where to look for a place to cut. Use a stack when merging only a part would leave `main` broken.

**What you fix on the way,** such as a flaky test, a bug that was already there, a tool or a guideline, goes with the change only when it is about the same thing, or the change can't be right without it. Otherwise it gets a branch from `main` and a pull request of its own, so that neither waits for the other's review.

**The title is the changelog's line:** `<type>(<scope>): <what changes, in lower case, no full stop>`. The type follows who notices, not the kind of file:

- `feat` or `fix` when someone who uses the app, `pad` or the API does, its documentation and `pad`'s help included; `perf` when it is only faster.
- `docs`, `test`, `ci`, `build`, `chore` or `refactor` when nobody does. These stay out of the changelog.
- `!` after it when someone's data, script or habit breaks.

**The description** follows `.github/PULL_REQUEST_TEMPLATE.md`, starts with `Closes #<n>` for an issue (`Part of #<n>` while some of it is left), and is written for someone who wasn't here:

- What was wrong or missing, and what is different now, in two or three sentences.
- `## Done when`: each line ticked, or why it is open.
- `## Walkthrough`: what to read first, and the choices that aren't obvious.
- The checklist's answers, what you ran, and what you did **not** try.
- `## Needs a decision`: the open choices, or "none".
- `## Risk` for a risky change, and `## Screenshots` when a screen changes.
- `## Notes`: whether this is a good point to cut a release. Wait while a series is under way. Never merge the release pull request, or change the version.

**When whoever updates has something to do,** add this, with the two marker words nowhere else in the description, and each line whole:

```
## Release note

BEGIN_COMMIT_OVERRIDE
feat(web)!: <the title again>

BREAKING CHANGE: <what changes for them, and what to do>
END_COMMIT_OVERRIDE
```

When nothing breaks, leave out the `!` and the `BREAKING CHANGE:` line, and write `upgrade: <what to do>` in its place.

**When a picture shows it better than words,** publish an artifact and link it: screens before and after, a flow, measurements, a rehearsal's counts, options to try side by side. A small pull request needs none.

- Write one subject in a `.md` or `.html` file, outside the repository or in `dist/`, and run `bun run pr:artifact <pr> <file>`. It needs `gh extension install github/gh-pr-artifact` once. Publish under the same name again after a push that changes what it shows.
- Images and videos that a `.md` shows go with it. An `.html` has everything inside, and reads well in both themes and on a phone.
- The description still stands alone. Use made-up data only, never a real note or token. Open it once before you rely on it.

**In a stack,** join each to the ones below: `gh stack link <lowest> … <this>`.

## 5. Merge it, and see it live

- The user merges, unless they said you may. Even then, never a risky change, one with an open decision, or half a stack.
- After a merge to `main`, `GET /api/health` answers 200 with the merged commit. If it doesn't, say so at once.
- **Did something cost time?** A correction, a CI failure, a command that failed twice, guidance that was wrong or missing: load `retro`.

**Stuck, or found a better way?** Push a draft that shows the options, label the issue `needs-decision` (or `blocked`) in place of `in progress`, and wait.

## Find the cause

A theory read from the code, before the bug can be repeated, is the usual way to fix the wrong thing.

1. **Make one command that fails because of this bug,** and run it. It shows the symptom that was reported, not another one nearby. Prefer a test (`bun test <file> -t "<name>"`). Otherwise `bun run pad` or `curl` on a server of your own, or `git bisect run <command>` when it used to work. For an error in production, start from its request id, or `bun run logs:summary --since=7d`. Keep tokens and the text of notes out of what you show.
2. **Make it quick and steady.** Fix the clock, the seed and the ports. When it fails only sometimes, make it fail more often (`--rerun-each=50`, or beside the whole suite) until a fix can be told from luck.
3. **Make it smaller:** take away one thing at a time until taking anything else makes it pass.
4. **List the likely causes,** each with a prediction: "if it is this, changing that makes it pass". Drop those without one.
5. **Test one cause at a time.** Give every temporary log the same odd prefix, so that a search finds them all.
6. **Say what the cause is, and show it:** turning it on and off turns the failure on and off. Asked only why, report this with the smallest fix, take out what you added, and stop.
7. **To fix it,** turn the small case into a test that fails where a real caller comes in. Then fix, look for the same mistake elsewhere, and run the first command again. If no test can reach it, report that: the design is part of the problem.

**The cause is in a library or a tool, not in our code?** Load `dependencies` now: it says how to leave a test that notices the fix, and how to report it.

**Can't repeat it?** Say what you tried and what would help, such as a log line or a recording. A guess isn't a fix.

_"Find the cause" is adapted from `diagnosing-bugs` in [mattpocock/skills](https://github.com/mattpocock/skills) (MIT, © 2026 Matt Pocock)._
