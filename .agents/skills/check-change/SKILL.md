---
name: check-change
description: Check a change against this project before it is merged, from cleaning it up to proving each bug found. Use before opening a pull request, or when asked to review, check or simplify a branch, a diff or a pull request here. Runs the agent's own review too, and adds what that can't know.
---

# Check a change

Find what would hurt someone if this were merged. Lint, types and formatting are the machine's: don't report them.

**Whose change is it?** On your own branch, apply the cleanup and the fixes. On someone else's, change nothing: skip step 1, and report.

**What is compared:** `git diff origin/main...HEAD`, or the branch below in a stack, with what isn't committed yet.

## 1. Clean it up

First, since it changes what is reviewed. Start from passing tests of what the change touches, so that a failure is yours.

Use your own tool for this if you have one (`/simplify` in Claude Code), on the changed lines alone. Otherwise go over them once:

- **Delete** what nothing calls, an option with one value, a fallback for what can't happen, code for later, an edit nobody asked for.
- **Reuse** what exists: search for each new helper's verb and noun, then look at what Bun and the platform have. Share a piece of code at its third copy, or at the second when both must change together.
- **Flatten:** return early, inline a wrapper used once, derive a value instead of keeping it.
- **Rename** what needs its comment to be understood.

Whoever does it, **leave what looks redundant and isn't:** an `owner_id` or deleted-notes filter, a transaction, a scope, an error code, an accessible name, a pending state, a comment that says why. Look for the commit that brought a guard before you remove it. Never loosen a check or drop a case that a test covers. Size alone is no reason to split a file. Stop when the next edit only moves code.

Done when those tests pass again and the diff is smaller, or you can say what got clearer.

## 2. Compare it with the request

Read the issue or the request, then each line of "Done when": what is missing, half done, or not what was asked? Whatever in the diff the request doesn't explain is a finding or a question.

## 3. Answer the checklist

Run `bun run checklist` (`--base=<branch>` in a stack) once, with its output in a file, since it is long, and the tests it names. Answer every question by trying it, or say why it doesn't apply. It is where to start, so also ask what this change opens that no question names. Then load, as steps of their own:

- `security`, when it changes a route, who may do what, sharing, how a note is shown, or a log. No account may see or change what is another's.
- `performance`, when it adds a query, something polled, a long list, or code the app loads at first, a few KB included. No query inside a loop over notes, and a cost is two measured numbers, `main`'s and yours: one alone says nothing, and an estimate isn't a measurement.
- `risky-change`, when it could lose data, show it to another account or break the deploy, a new way to delete included. Its backup and rehearsal come before the merge.

## 4. Look for bugs

**Start your own review tool first, if you have one:** in Claude Code, the `code-review` skill at the `high` level. Don't skip it because you mean to read the diff yourself: the two find different things. If you can't start it, ask the user to, and go on.

**Commit first, and change nothing in that folder until it ends.** It reads the files as they are, so an edit half way mixes what it reviewed with what it didn't. Meanwhile, run the tests, read, answer the checklist, or work in another worktree.

It doesn't know what follows, so look for this either way:

- **Read each changed function whole, and its callers.** Read the removed lines as closely as the added ones: what did they guard?
- **Data:** a check and its write outside one transaction; an `If-Match` accepted and ignored; an edit of a note that leaves no revision; something in the trash that is listed or changed.
- **Many at once:** when some of several fail, does the person learn what was done and what wasn't? Try none, one, many, and a page's last item.
- **Time:** month ends and time zones, two requests together, an answer that comes late, a connection lost half way.
- **Versions apart:** an older `pad`, a page kept offline and an older server each lack the new field. Look at what each client shows.
- **Every way in:** the API's description, each client, and the comments, docs and skills that describe it.
- **Tests that prove nothing:** break the code each new test is about, and see it fail. An isolation test needs the other account to have something to leak.
- **Limits that only go down:** a number raised in a test, or an entry added to a list of exceptions, is a finding until its reason is written there.
- **Screens:** use it at a phone's width, in both themes and languages, with long names and many items, by keyboard, and with the request failing.

## 5. Prove each finding

Write the input and the wrong result, and run it: a test that fails, a request to a throwaway server (`bun run rehearse`), a screenshot. Drop what you can't show, or ask it as a question. That goes for what your own review found too. Then look for the same mistake elsewhere in the diff.

To break or undo code, edit the lines and put them back. `git stash` is shared by every worktree here.

## 6. Report

Worst first, each with `file:line`, what goes wrong and for whom, and the smallest fix.

- **Must fix:** someone is hurt, or a promise to a client breaks.
- **Worth fixing:** real, and can wait.
- **Harder to change later,** as a suggestion: a name that hides what a thing does, one rule in two places, values that always travel together with no type, a layer nothing needs yet.

Leave out taste. End with what you checked and what you didn't, and whether your own review tool ran: with no findings, that is the report.

**On your own branch,** fix what must be fixed: a test that fails, then the fix. When the last one is in, run `bun run test:unit && bun run lint` and the browser tests of the area, once for all of them. A mistake that a machine could have found gets a test or a lint rule, and one that takes judgement an item in `checklists/`.

_Adapted in part from `code-review` in [mattpocock/skills](https://github.com/mattpocock/skills) (MIT, © 2026 Matt Pocock)._
