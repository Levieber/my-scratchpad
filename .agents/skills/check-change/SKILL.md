---
name: check-change
description: Check a change against this project before it is merged, from cleaning it up to proving each bug found. Use before opening a pull request, or when asked to review, check or simplify a branch, a diff or a pull request here. Runs the agent's own review too, and adds what that can't know.
---

# Check a change

Find what would hurt someone if this were merged. Lint, types and formatting are the machine's: don't report them.

**Whose change is it?** On your own branch, apply the cleanup and the fixes. On someone else's, change nothing: skip step 1, and report.

**What is compared:** `git diff origin/main...HEAD`, or the branch below in a stack, with what isn't committed yet.

## 1. Clean it up

First, since it changes what is reviewed, and from passing tests of what it touches. How much code did it add? In a stack, put the branch below in place of `origin/main`.

```sh
git diff --numstat "$(git merge-base origin/main HEAD)" -- src scripts integrations ':!*.md' ':!*.json' ':!*.lock' | awk '{n += $1} END {print n + 0}'
```

- **Over 300 lines:** run your own tool on the changed lines, if you have one (`/simplify` in Claude Code).
- **Fewer, or no such tool:** go over the changed lines once. Delete what nothing needs, reuse what exists (search for each new helper's verb and noun), flatten, and rename what needs its comment to be understood.

Either way, **leave what looks redundant and isn't:** a filter by whose data it is or by what is deleted, a transaction, a scope, an error code, an accessible name, a pending state, a comment that says why. Look for the commit that brought a guard before you remove it. Never loosen a check or drop a case that a test covers. Then run those tests again.

## 2. Compare it with the request

Read the issue or the request, then each line of "Done when": what is missing, half done, or not what was asked? Whatever in the diff the request doesn't explain is a finding or a question.

## 3. Answer the checklist

When step 4 starts a review tool, start it first, and do this step while it runs. Run `bun run checklist` (`--base=<branch>` in a stack) once, with its output in a file outside the repository, and the tests it names. Answer every question by trying it, or say why it doesn't apply. Also ask what this change opens that no question names. Then load, as steps of their own:

- `security`, when it changes a route, who may do what, sharing, how a note is shown, or a log.
- `performance`, when it adds a query, something polled, a long list, or code the app loads at first. A cost is two measured numbers, `main`'s and yours.
- `risky-change`, when it could lose data, show it to another account or break the deploy, a new way to delete included. Its backup and rehearsal come before the merge.
- `writing-docs`, when it changes documentation, a skill, a checklist, `AGENTS.md` or comments, or makes any of them wrong.

## 4. Look for bugs

**Start your own review tool, if you have one** (the `code-review` skill in Claude Code), at the level that fits what the change can hurt:

- **`high`:** saved data, accounts, permissions, sharing, a new route or tool, several clients at once, or the deploy (settings, `Dockerfile`, `.infra/`, workflows).
- **`medium`:** any other change in what the app, `pad`, the API or a script does, even of one line.
- **None:** nothing runs differently, as with docs, tests, comments and renames.

Reading the diff yourself doesn't replace it: the two find different things. If you can't start it, ask the user to, and go on. **Commit first, and change nothing in that folder until it ends.** Meanwhile, do step 3.

It doesn't know what follows, so look for this either way:

- **Read each changed function whole, and its callers.** Read the removed lines as closely as the added ones: what did they guard?
- **Data:** a check and its write outside one transaction; an `If-Match` accepted and ignored; an edit of a note that leaves no revision; something in the trash that is listed or changed.
- **Many at once:** when some of several fail, does the person learn what was done and what wasn't? Try none, one, many, and a page's last item.
- **Time:** month ends and time zones, two requests together, an answer that comes late.
- **Versions apart:** an older `pad`, a page kept offline and an older server each lack the new field.
- **Tests that prove nothing:** break the code each new test is about, and see it fail. An isolation test needs the other account to have something to leak.
- **Tests that pass only on a fast machine:** most tests that fail now and then in CI ran out of time or of processor there. Run each test file you added or changed on four cores, with half the usual time (`taskset` is for Linux):

  ```sh
  taskset -c 0-3 bun test --parallel=4 --timeout=2500 <file> <file>
  ```

  It halves the limit of the unit tests. A browser test keeps its own of 20 s, so compare its time with the others in its file.

  For one that fails, start fewer programs, call the code in the test's own process, make what it needs through the API, or run what doesn't depend on each other at the same time. Never drop a check, and don't give it longer.

## 5. Prove each finding

Write the input and the wrong result, and run it: a test that fails, a request to a throwaway server (`bun run rehearse`), a screenshot. Drop what you can't show, or ask it as a question. That goes for what your own review found too. Then look for the same mistake elsewhere in the diff.

**Setting one aside takes the same proof.** "Rare", "only for a moment" and "recovers by itself" are claims too: run the case on `main` and on your branch, and time it. A case that your change makes worse must be fixed. Any other that you would leave goes to the user as a decision, with what you measured, and no answer isn't a yes.

To break or undo code, edit the lines and put them back. `git stash` is shared by every worktree here.

## 6. Report

Worst first, each with `file:line`, what goes wrong and for whom, and the smallest fix. Say which **must be fixed** (someone is hurt, or a promise to a client breaks) and which can wait. End with what you checked and what you didn't, and at which level your own review ran.

**On your own branch,** fix what must be fixed: a test that fails, then the fix. When the last one is in, run `bun run test:unit && bun run lint` and the browser tests of the area, once for all of them.

**When a second review finds more of the same kind, stop fixing them one at a time.** Each fix is opening the next. Write what the findings have in common, and look for a design where none of them can happen: often one that changes less of what other screens or callers count on. When they are about what happens in which order, write a law (`test/laws.ts`) before the next fix, and see it find the ones you know. Then repeat it, since each run tries other cases and one misses rare orders: `bun test <file> --rerun-each=100`.

**A bug that a lighter review let through isn't a reason for a heavier one.** It gets a regression test, and what would have stopped it where the code is written: a lint rule or a test for the whole kind, an item in `checklists/` when it takes judgement, or a line in the skill for that work.

_Adapted in part from `code-review` in [mattpocock/skills](https://github.com/mattpocock/skills) (MIT, © 2026 Matt Pocock)._
