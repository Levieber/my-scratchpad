# Writing an issue

An issue is the contract its pull request is checked against. Write it so that someone with no memory of the conversation behind it, a person or an agent, can build it without asking. Implementing one is [implementing.md](implementing.md).

## Before writing

- **Search first** (`gh issue list --state all --search "<words>"`): extend or link an existing issue rather than open a twin.
- **Read the code it touches**, so Context names real files and Decisions fit what exists.
- **Settle every choice that changes what the person gets.** An open question either gets answered before the issue is filed, or the issue is labelled `needs-decision` and says what is open.

## Shape

- **One issue, one pull request.** Bigger work becomes a series of issues, each shippable alone.
- **Nothing put off is left in passing.** What an issue, or the work on it, leaves for later is either filed as its own issue and linked (`#N`), or written as not wanted. A "later" with neither is lost once the issue closes.
- **Title**: the outcome in plain words, as a person would ask for it ("Due dates", "Links that survive renames"); no prefix.
- **Labels** (what each means: [implementing.md](implementing.md#labels)): the kind (`enhancement`, `bug`, `documentation`, plus `accessibility` where it applies); a priority (`P1`, `P2`, `P3`), which the maintainer sets, as they set its milestone (the goals, numbered in the order they are worked on); `ready` only when nothing is left to decide, else `needs-decision`; `blocked` only while it waits on something no open issue here tracks (access, a release outside the repo), since a wait on another issue is a series line (below).

The body, in this order:

| Section        | Holds                                                                                                                                                                                                                                                                                                                                                              |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `## Objective` | One or two sentences: what a person can do once it is done, and why.                                                                                                                                                                                                                                                                                               |
| `## Context`   | Optional. The terms the issue uses and what exists today, with the files that hold it, so the reader starts from the code.                                                                                                                                                                                                                                         |
| `## Done when` | A checklist (`- [ ]`), each item observable and testable on its own: what a person sees or does, or what the API answers. A new capability lists its API (method, path, what it takes and answers) and the clients that get it (PWA, `pad`, MCP), since the API comes first. A change to something the README pictures has a [README item](#the-readmes-pictures). |
| `## Decisions` | What is settled and not reopened, each with its reason: where data lives, what a refusal answers (a code from `src/shared/errors.ts`), whether it needs a migration (then it is a [risky change](risky-changes.md)), what it leaves out. Dependencies as "Depends on #N", each also in a series line.                                                              |
| `## Prototype` | Optional, for what the PWA shows: "A sketch with sample data, not the final design.", then each image with an italic caption.                                                                                                                                                                                                                                      |

A bug reads the same way: the Objective is what goes wrong and what should happen instead, Context has the steps that show it, and the first Done when item is a test that fails today.

After a `---`, each series the issue is in lists its build order on a line of its own: `Part of a planned series, in build order: #21 → #22 → …`. The issue waits for the open issues before it in every one of them, whatever their milestone or priority, and the pick order follows that ([implementing.md](implementing.md#picking-the-next-one)). So an issue that depends on another names it in a series line, even a series of two.

### The README's pictures

The README shows the app as it is, and nothing in CI notices when a picture no longer does. So an issue that changes something one of them shows ([which there are](screenshots.md#the-readmes)) ends its Done when with an item saying so, naming what changes in them:

```
- [ ] **README:** the pictures this changes show it (the board, its cards showing a property), rebuilt with `bun run build:screenshots` and their descriptions checked (`docs/screenshots.md`).
```

One that adds a screen worth showing there says instead what its new picture shows. One whose change no picture shows (an API, a dialog, an option that is off by default) has no such item.

## Prototypes

A sketch of the screen, made like a pull request's screenshots ([screenshots.md](screenshots.md)): a scenario with made-up notes, or a static page shot in Chrome. Upload with `bun run pr:assets --folder issue-prototypes <png>...`, which puts the images on the `assets` branch and prints the `<img>` lines to paste. It pushes, so only once the issue is going to be filed.

## Filing

`.github/ISSUE_TEMPLATE/` has a template for a feature and one for a bug, with the sections above; `gh issue create --body-file` ignores them, so the draft follows this page.

Show the draft to the person who asked for it, then create it with `gh issue create --title "…" --body-file <file> --label …`, the body written to a file outside the repository.
