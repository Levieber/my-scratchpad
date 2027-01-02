---
title: Plans and logs with agents
summary: Agree on a plan with an AI agent in a note, follow its work, and look over what it changed.
---

An agent such as Claude Code reads and writes the same notes you do.

1. Make a page for the project. Tell the agent its name.
2. Ask the agent to write its plan there as a list of tasks. Change the plan as you would any note: the agent reads your version before going on.
3. As it works, the agent ticks off tasks, and lists show how far the plan is. Ask it to keep a log if the work is long.
4. Open <<ui:shell.agents>>, in the sidebar, to see what agents changed. Choose <<ui:agents.markReviewed>> for what you agree with, and <<ui:agents.revert>> to undo the rest.

<!-- advanced -->

This is how an agent keeps a plan and a log that a person can follow.

**The plan** is one note under the project's page, tagged `plan`, with a task for each step:

```text
## Goal
Imports show a preview before anything is saved.

## Steps
- [x] Read how imports work today
- [ ] Add the preview
- [ ] Try it with a large file

## Decisions
- The preview reads the file on the server, so every client gets it.
```

- Tick a step by replacing its line alone (`scratchpad_replace`, `pad replace`), never by sending the whole note, so a change the person made meanwhile stays.
- Read only the section you need of a plan or a log that has grown long (`scratchpad_get` with `section`, `pad show --section`). Without one, `scratchpad_get` lists the sections of a long note, as `pad show --outline` does.
- Open the note a `[[link]]` names without searching for it (`scratchpad_get` with `link`, `pad show --link`).
- Before going on, read what changed since you last read the note (`scratchpad_diff` with `since`, `pad diff --since`).
- Write a decision in the plan when it is made, with its reason.

**The log** is another note, tagged `log`, that only grows. Append a line for each thing done (`scratchpad_append`, `pad append`), with the time first:

```text
2026-09-23 14:02 — read the import code; it saves in one transaction
2026-09-23 14:40 — preview answers the first 20 notes
```

This note shows every plan and the latest logs of a project:

````markdown
```pad-view
query = '#plan in:"Project X"'
layout = "board"
group = "checklist"
```

```pad-view
query = '#log in:"Project X"'
limit = 5
```
````
