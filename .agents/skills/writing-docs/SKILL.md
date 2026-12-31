---
name: writing-docs
description: Write, change or prune what people and agents read here, such as a comment, a page of the app's documentation, docs/, AGENTS.md, a skill, a checklist item or a test's name. Use when a change makes any of them wrong, when adding one, or when one is long, wrong or repeated.
---

# Writing for whoever comes next

The reader doesn't know why something is so, and wasn't here when it changed. Write what they can't find out alone, once, where they will look. Delete the rest.

## 1. Choose the place

**By reader.** One text never serves two of them.

- **Someone who uses or runs Scratchpad** has the app's documentation, `src/modules/docs/server/manual/`, and the README as its front door. They have no checkout: nothing they are shown names a file in `docs/`.
- **A developer** has `CONTRIBUTING.md` for how to work here, and `docs/` for how it is built and why.
- **An agent** has `AGENTS.md` for the few rules of every change, and `.agents/skills/` for how to do each kind of work.
- **All of them, and scripts,** share `contracts/` and `checklists/`.

**By fact,** the first that fits. It goes there only:

1. A machine can check it: a type, a lint rule or a test, whose message says what to do instead.
2. It explains one line, function or file: a comment there.
3. It takes judgement, when certain files change: an item in `checklists/`, with its `when`.
4. It is a promise to a client, or a difference between clients on purpose: `contracts/`.
5. It is how to do a kind of work well: the skill for that work.
6. It is a decision across files that someone would otherwise "fix": `docs/`.
7. It is a measurement, an option not taken or the story of the change: the pull request or the issue.
8. It is one person's preference, or where a secret is: not in this repository.

A line in `AGENTS.md` is the last resort, since every session pays to read it.

## 2. Write it

- **In the present, and true by itself:** no dates, issue or pull request numbers of ours, "now", "new", "no longer" or "legacy".
- **What to do or what was decided first, then why.** One idea in a sentence, everyday words, and the name the code uses.
- **Point to a list that changes** instead of copying it, unless a test compares the two.
- **Run every command you write,** as written, somewhere it can do no harm. A warning goes beside its step.

**A comment** gives a reason, an invariant, an order that matters, a limit from outside (with its link), or what breaks if someone "fixes" the line. It never says what the next line does or keeps old code.

```ts
// No: loop over the notes and skip the deleted ones
// Yes: deleted notes keep their pins, so restoring one brings its pin back.
```

**A test's name** is a sentence that is true when it passes: "a deleted note keeps its pin".

**A page of the app's documentation** is in both languages, changed together:

- Start from what the person wants to do, and give the steps with the app's controls. What is written by hand comes after `<!-- advanced -->`.
- Never type what the code knows, such as a control's name, a limit or a list of fields: another page shows the `<<…>>` that fills it in.
- A page about running a server uses none of those, and links other pages by file: whoever has no server yet reads it on GitHub.
- Its test fails when the English changes until the Portuguese is reviewed: read the Portuguese, don't only make the test pass.

## 3. Write a skill

It is enough by itself: an agent does the work without opening a doc or another skill to understand it. And every line is paid for each time it loads, so **leave out what a good agent does anyway,** and what a test, a lint rule or a checklist already holds.

- **The description decides whether it is read.** What it does, then "Use when", in the words of someone asking. No two skills fit the same request.
- **Practices, not the state of the code.** For each line, ask whether an ordinary change to the code would make it false without a test failing, such as a new value, a renamed helper or another library. If so, remove it, or say how to find today's answer. A file's path is fine, since a test fails when it is gone. No: "Pinned notes: 8". Yes: "Give every list a limit, as a named constant, and test one item past it."
- **A rule tells the reader what to do.** Written as what the code does, it is false as soon as one file breaks it. No: "Settings are read in `src/config/`". Yes: "Read a setting in `src/config/` alone".
- **Nothing that planned work will make false.** Would an open issue make the line false? Then it belongs in that issue. When the work can't be done without it, give the practice first, and keep what is only true of today's tool together in one part.
- **Each rule has a source besides "the code does it":** a published standard, the maintainer's decision, a bug that happened, or safety.
- **No links to files here.** A path, written whole, says where to look or what to edit. `docs/` is named only as something to update.
- **Another skill is a step with its condition:** "Changes a route: load `security` now".
- **Costliest mistake first,** in a list of rules. Each says what to do in its first words. A step that must not be skipped gets a line of its own, says so, and why.
- **Show a rule as a `// Wrong` and `// Right` pair of code only when the mistake is costly:** it loses data, leaks between accounts, breaks a script, or agents made it here. Use made-up names. One sentence does for the others.
- **Everything is in `SKILL.md`,** since an agent may never open a second file. For the exception, `REFERENCES` in `test/docs.test.ts` says what it takes.

**Read it once more, only for lines that say what the code does today.** Do this as a pass of its own: whoever wrote such a line knows the code, and doesn't notice it while reading for something else. Turn each into what to do, a test whose message says it, or nothing.

## 4. With every change

1. **Find what describes it:** `git grep -n "<old name, route, flag or value>" -- ':!repos' ':!CHANGELOG.md'`, and read the comments around the lines you changed.
2. **Update, move or delete it on the same branch.** A wrong text is worse than none.
3. **When you remove a passage,** give each fact in it a home, or say in the pull request that it is gone and why.
4. **Check it:** `bun test test/docs.test.ts test/examples.test.ts test/http.test.ts test/clients.test.ts test/modules/docs && bun run lint`. Before a pull request, run `bun run checklist` too, and answer its questions.
