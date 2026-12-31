---
name: writing-docs
description: Write, change or prune what people and agents read here, such as a comment, a page of the app's documentation, docs/, AGENTS.md, a skill, a checklist item or a test's name. Use when a change makes any of them wrong, when adding one, or when one is long, wrong or repeated.
---

# Writing for whoever comes next

The reader doesn't know why something is so, and wasn't here when it changed. Write what they can't find out alone, once, where they will look. Delete the rest.

## 1. Choose the place

**By reader.** One text never serves two of them.

- **Someone who uses or runs Scratchpad** has the app's documentation, `src/modules/docs/server/manual/`, and the README as its front door. The app's own words are in `src/shared/i18n/`. They have no checkout: nothing the app, the API, `pad` or MCP shows them names a file in `docs/`.
- **A developer** has `CONTRIBUTING.md` for how to work here, and `docs/` for how it is built and why.
- **An agent** has `AGENTS.md` for the few rules of every change, and `.agents/skills/` for how to do each kind of work.
- **All of them, and scripts,** share `contracts/` (promises a test compares with the code) and `checklists/` (what takes judgement to check when certain files change).

**By fact,** the first that fits. It goes there only:

1. A machine can check it: a type, a lint rule or a test, whose message says what to do instead.
2. It explains one line, function or file: a comment there.
3. It takes judgement, when certain files change: an item in `checklists/`, with its `when`.
4. It is a promise to a client, or a difference between clients on purpose: `contracts/`, in TOML for a list and Markdown for a format.
5. It is how to do a kind of work well: the skill for that work.
6. It is a decision across files that someone would otherwise "fix": `docs/`.
7. It is a measurement, an option not taken or the story of the change: the pull request or the issue.
8. It is one person's preference, or where a secret is: not in this repository.

A line in `AGENTS.md` is the last resort, since every session pays to read it.

## 2. Write it

- **In the present, and true by itself:** no dates, issue or pull request numbers of ours, "now", "new", "no longer" or "legacy". Git and the changelog have the history.
- **Link another project's issue when it is the reason,** such as a bug of a library that we work around. Say what is wrong and what can go once it is fixed, so that the text stands without opening the link. `test/docs.test.ts` has the list of projects that may be linked.
- **What to do or what was decided first, then why.** One idea in a sentence, everyday words, and the name the code uses.
- **Whole sentences.** Shorten by removing facts, not words: a line of fragments and symbols takes longer to read than two sentences.
- **Point to a list that changes** instead of copying it, unless a test compares the two.
- **Run every command you write,** as written, somewhere it can do no harm. A warning goes beside its step.

**A comment** gives a reason, an invariant, an order that matters, a limit from outside (with its link), or what breaks if someone "fixes" the line. It never says what the next line does, stands in for a better name, or keeps old code. A file starts with what it is for when its name doesn't say. An exported function gets a line only for what its signature leaves out, such as a unit, what `null` means or who may call it. A lint disable carries its reason after `--`.

```ts
// No: loop over the notes and skip the deleted ones
// No: changed in #212 to fix the bug with deleted notes
// Yes: deleted notes keep their pins, so restoring one brings its pin back.
```

**A test's name** is a sentence that is true when it passes: "a deleted note keeps its pin", not "works with deleted notes".

**A page of the app's documentation** is in both languages, changed together:

- Start from what the person wants to do, and give the steps with the app's controls. What is written by hand comes after `<!-- advanced -->`.
- Never type what the code knows, such as a control's name, a limit or a list of fields: another page shows the `<<…>>` that fills it in.
- A page about running a server uses none of those, and links other pages by file: whoever has no server yet reads it on GitHub.
- Follow its steps from the start before it ships. Its test compares the languages, runs the examples, and fails when the English changes until the Portuguese is reviewed: read the Portuguese, don't only make the test pass.

## 3. Write a skill

It is enough by itself: an agent does the work without opening a doc or another skill to understand it.

- **The description decides whether it is read.** What it does, then "Use when", in the words of someone asking. No two skills fit the same request.
- **Steps, each with a way to tell it is done.** One that must not be skipped says so, and why.
- **Practices, not the state of the code.** For each line, ask whether an ordinary change to the code would make it false without a test failing, such as a new value, a renamed helper or another library. If so, remove it, or say how to find today's answer. A file's path is fine, since a test fails when it is gone. What each file holds, and the names inside it, are for the reader to find there. No: "Pinned notes: 8". Yes: "Give every list a limit, as a named constant, and test one item past it."
- **A rule tells the reader what to do.** Written as what the code does, it is false as soon as one file breaks it, and nobody can tell whether the file or the rule is wrong. No: "Settings are read in `src/config/`", or "some commands break this". Yes: "Read a setting in `src/config/` alone". How a tool works, which the reader needs to use it, is described as it is.
- **Nothing that planned work will make false.** Would finishing work that an open issue already plans make the line false? Then it belongs in that issue, or beside the code it is about. When the work can't be done without it, such as how today's database is used, give the practice first, and keep what is only true of today's tool together in one part.
- **Each rule has a source besides "the code does it":** a published standard, the maintainer's decision, a bug that happened, or safety. The code can be wrong. Check it against the rule before using it as an example.
- **No links to files here.** A path, written whole, says where to look or what to edit. `docs/` is named only as something to update. Links to published guidance are fine.
- **Another skill is a step with its condition:** "Changes a route: load `security` now". The rule that can't be missed is written there too.
- **A rule of up to three lines may be repeated** in each skill that needs it. A longer procedure is in one, loaded at that step.
- **Costliest mistake first,** in a list of rules. Each says what to do in its first words, so that a reader who stops there still does it right.
- **Show a rule about code as a pair,** when agents get it wrong or words alone leave doubt: why it matters in a sentence, the wrong code, then the right code, each a few lines. Name what is wrong in the first. Use made-up names, so that it stays true when the code changes. Begin the halves with `// Wrong` and `// Right`, as a test reads each on its own. A rule that is clear without one has none, and neither does a step of a workflow.

````md
**Work out what follows from other values while rendering.** An effect shows the old value first, and the two can disagree.

```tsx
// Wrong: a second copy, kept up to date by an effect
const [total, setTotal] = useState(0);
useEffect(() => setTotal(items.length), [items]);

// Right: worked out from the one copy
const total = items.length;
```
````

**Everything is in `SKILL.md`,** since an agent may never open a second file. A file in the skill's `references/` folder is an exception, for when all of these hold:

- Only some runs need it, and the step that opens it says which: "Making an image: read `references/images.md` now".
- It is long enough to be in the way of the others, such as a format or a set of examples.
- The work isn't wrong without it: the rule that can't be missed is in the step too.
- It sends the reader to no further file, and repeats nothing in `SKILL.md`.

Add it to `REFERENCES` in `test/docs.test.ts`, with the reason.

**Read it once more, only for lines that say what the code does today.** Do this as a pass of its own, after the last edit and before anyone else reads it: whoever wrote such a line knows the code, and doesn't notice it while reading for something else. Look for a helper's name, what a file holds, and where to register something. Turn each into what to do, a test whose message says it, or nothing.

**Real work is its trial.** Don't set up made-up tasks to compare versions of it. When a task that uses it goes wrong or costs too much, `retro` finds the line that was missing or not followed. See whether the agent loaded the skill, what it opened besides, and what it guessed. Fix the skill, not the prompt.

## 4. With every change

1. **Find what describes it:** `git grep -n "<old name, route, flag or value>" -- ':!repos' ':!CHANGELOG.md'`, and read the comments around the lines you changed.
2. **Update, move or delete it on the same branch.** A wrong text is worse than none.
3. **When you remove a passage,** give each fact in it a home, or say in the pull request that it is gone and why.
4. **When the code and a guideline disagree,** follow the guideline in what you write, and report the difference. Don't copy the code beside it, and don't fix that code in the same change unless asked.
5. **Read it back without the diff,** as someone who never saw what was there before.
6. **Check it:** `bun test test/docs.test.ts test/examples.test.ts test/http.test.ts test/clients.test.ts test/modules/docs && bun run lint`.
