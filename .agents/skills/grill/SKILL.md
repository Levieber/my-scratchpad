---
name: grill
description: Interview the user in rounds until a plan, design or term has no open decision, then write each decision where this repository keeps it. Use when the user says "grill me", asks to stress-test an idea, or accepts your offer to do it. For a screen's look, use mockup-first.
---

# Grill

An interview that ends when nothing is silently assumed. Facts are yours to find; decisions are the user's to make.

It starts when the user asks. When a change has several open decisions that only they can make, offer it in one line and wait for a yes.

1. **Ground it:** read the issue, the code and docs it touches, and the user's scratchpad for what they already decided. Never ask what you could look up.
2. **Draw the decisions as a tree:** each one opens others. A question can be asked once every decision it depends on is settled.
3. **Ask in rounds:** all the questions that can be asked now, at most four (Claude Code's question dialog holds four), those that settle most first. Each has a recommended answer and its cost, worded so that "yes" accepts it. A question that depends on another in the same round waits for the next.
4. **Wait for the answers,** then redraw the tree: an answer can close branches or open new ones.
5. **Push where it is soft:**
   - **Words:** a term used in two senses, or against the name the code or the user's documentation (`src/modules/docs/server/manual/en/`) gives it. Propose one name.
   - **Cases:** invent one at each edge: nothing, many, offline, two devices at once, another account, an agent instead of the person, a note in the trash, undoing it.
   - **Claims:** when the user says how something works and the code disagrees, show the line and ask which is right.
   - **Scope:** what is left out, and which client goes without it.
6. **Stop** when no question is left. Read the decisions back in a short list, and start nothing until the user confirms it.

## Write it down

Skip this when the user only wanted to think aloud. Otherwise ask where the decisions go, in the last round, and recommend the homes below. The user can choose another place, such as a note in their scratchpad (tell them its title) or a file. Each decision has one home, and is written once confirmed:

| What was settled                                       | Where it goes                                                                                     |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| What to build, and what is left out                    | The issue's `## Done when` and `## Decisions` ([create-issue](../create-issue/SKILL.md))          |
| A choice across files that a reader would try to "fix" | `docs/`, with its reason, on the branch that builds it ([writing-docs](../writing-docs/SKILL.md)) |
| A name people see                                      | The user's documentation and `src/shared/i18n/`, in both languages, on the same branch            |
| A name only the code has                               | The type or module itself                                                                         |
| A difference between clients                           | A row in `docs/clients.md`                                                                        |
| An option not taken                                    | The issue or the pull request                                                                     |
| What nobody could answer yet                           | The issue, labelled `needs-decision`                                                              |

A choice earns a place in `docs/` only when it is hard to reverse, surprising without its reason, and had a real alternative.

_Adapted from `grill-me`, `grill-with-docs` and `domain-modeling` in [mattpocock/skills](https://github.com/mattpocock/skills) (MIT, © 2026 Matt Pocock)._
