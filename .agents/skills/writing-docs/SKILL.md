---
name: writing-docs
description: Write, update, or prune comments, docs/, AGENTS.md, skills, and test names — where a fact goes, what earns a comment, and how to check nothing went stale. Use when a change alters behavior something describes, when adding a comment or doc, or when a doc is long, wrong, or repeated.
---

# Comments and docs

The reader is a person or an agent who has the code open and doesn't know why it is so. Write what the code can't say; delete the rest.

## Where a fact goes

First match wins, and it goes there only. Everywhere else links to it.

| The fact                                                       | Its home                                                                                |
| -------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Can be checked by a machine                                    | A test, a type or a lint rule; its message says what to do                              |
| Explains one line, function or file                            | A comment there                                                                         |
| Is a rule for every change                                     | One line in `AGENTS.md`, which every session loads                                      |
| Tells a user how to do something                               | A page in `src/modules/docs/server/manual/`, in both languages (`docs/architecture.md`) |
| Is a step someone carries out                                  | A skill in `.agents/skills/`                                                            |
| Needs judgement to check, when certain files change            | An item in `checklists/`, with its `when`                                               |
| Is a promise the code keeps and a test compares                | `contracts/`: TOML for a list, Markdown for a format                                    |
| Is a decision across files                                     | `docs/`                                                                                 |
| Is a deliberate difference between clients                     | An entry in `contracts/clients.toml`                                                    |
| Is a measurement, an option not taken, the story of the change | The PR, its artifact, or the issue                                                      |
| Is a person's own preference or a secret's location            | Not this repository                                                                     |

## Comments

- **Write one for:** a reason, an invariant, a trade-off, an outside limit (a browser, an RFC, a library's bug, with its link), an order that matters, or what breaks if someone "fixes" it.
- **Don't write one for:** what the next line does, a name that could be better, a section heading in a short file, code kept for later.
- **Start a file** with what it is for and what it relies on, when its name doesn't say. Exported functions get a line only for what the signature leaves out: units, `null`, who may call it.
- **A lint disable** always carries its reason: `// oxlint-disable-next-line <rule> -- <reason>`.

```ts
// No: loop over the notes and skip the deleted ones
// No: changed in #212 to fix the bug with deleted notes
// Yes: deleted notes keep their pins, so restoring one brings its pin back.
```

## Docs, skills and test names

- **Present tense, true on its own:** no dates, issue or PR numbers, "now", "new", "no longer", "legacy". `docs/releases.md` and the changelog tell the history.
- **Decision first, then why.** One idea per sentence, everyday words, and the name the code uses (`owner_id`, not "the owner field").
- **Point to the source** instead of copying a list that changes: "scopes: `SCOPES` in `src/modules/access/domain/scopes.ts`". Copy it only when a test compares the two.
- **Shorten by deleting facts that are elsewhere,** not by squeezing words out: a line of fragments and symbols costs the reader more than two sentences. Before deleting a passage, name the home of each fact in it, or say in the PR that it is gone.
- **A skill** is steps with a way to tell each is done. Its `description` says what it does and when to load it, since that is all an agent sees first; its `name` is its folder's. Details only some runs need go in `references/`.
- **Run every command you write down,** or copy it from a script. Put a warning beside the step it is about.
- **A test's name** is a sentence that is true when it passes: "a deleted note keeps its pin", not "works with deleted notes".

## With every change

1. **Find what describes it:** `git grep -n "<old name, route, flag or value>" -- docs .agents AGENTS.md README.md src test`, and read the comments around the lines you changed.
2. **Update, move or delete it on the same branch.** A doc that is wrong is worse than none.
3. **Read it back without the diff:** would it make sense to someone who never saw the code before the change?
4. **Check:** `bun test test/docs.test.ts test/http.test.ts test/clients.test.ts && bun run lint` (links, paths, skill names, routes, client table). What a person sees in the app is `src/shared/i18n/`, in both languages.
