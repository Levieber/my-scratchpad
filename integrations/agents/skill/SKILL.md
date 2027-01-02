---
name: scratchpad
description: The user's personal scratchpad (notes shared between the user and AI agents). Use when the user says "remember", "note this", "jot down", "save to my scratchpad/pad/notes", asks what they wrote about something, refers to a note, TODO or idea they saved earlier, or when a plan or a long task deserves a note the user can follow. Also use to look up context before asking the user to repeat themselves.
---

# Scratchpad

Markdown notes with tags that the user reads and writes from a web app and the `pad` CLI. You use the same notes.

## Reaching it

1. **The `scratchpad_*` MCP tools**, when you have them. Each says what it does and takes.
2. **The `pad` CLI** otherwise: `pad --help`, then `pad <command> --help`. Add `--json` to read an answer as data. When `pad status` says `as human`, pass `--agent <you>`, so your writes are yours.
3. **HTTP** last: `pad status` shows the address, and `<address>/llms.txt` is an index of the API.

If the server doesn't answer, tell the user and suggest `pad status`.

## Looking things up

The app documents itself. Read the page you need, not all of them:

- `scratchpad_docs` with `query` finds pages and with `page` reads one (`pad docs search <words>`, `pad docs show <page>`).
- Useful pages: `search` for the operators, `properties` for dates and money in tags, `formulas` for totals, `templates` for recurring notes, and `working-with-agents` for keeping a plan and a log.
- Before writing a component's block, read its rules, fields and examples: `scratchpad_components` with its `name`, or `pad components <name>`.
- Not sure a block, formula or search does what you mean? Run it on sample notes first with `scratchpad_try` (`pad try --help`). It touches none of the user's notes and says what is wrong.

## Finding and saving

- **Search first.** When a note on the subject exists, add to it instead of making a second one.
- **Title** short and specific. **Tags** in lower case with hyphens: the project's name, and a kind such as `todo`, `idea`, `decision`, `plan` or `log`.
- **File it** under the project's page when there is one (`parent_id`, `pad add --parent <id>`).
- **Link** related notes with `[[Title]]`, and read the note a link opens with `link` in `scratchpad_get` (`pad show --link "<Title>"`).
- **Attach a file** with `pad files add <path> --note <id>`, and for an image say what it shows with `--alt "<words>"`: whoever reads only the text needs it. `scratchpad_files` (`pad files`) lists what a note has, and `pad files get <id>` saves one to read it.
- **Say the note's title** when you save something, so the user can find it.
- **Name your model** when you know its id: `model` on the tools that change something, `pad --model <id>`. Leave it out rather than guess.

## Changing a note the user may be editing

- Read only the part of a long note that you need: `scratchpad_get` lists its sections, then takes a `section` or `lines` (`pad show <id> --outline`, then `--section` or `--lines`).
- Change only the lines you mean to, with `scratchpad_replace` (`pad replace`). To add at the end, use `scratchpad_append` (`pad append`). Don't send a whole body to change a part.
- Pass `if_match`, the `updated_at` you read. If it is refused, the user changed the note: read it again and redo the edit.
- `scratchpad_diff` with `since` shows what changed since you last read it.

## Plans and logs

- **A plan** is one note tagged `plan`, with a task (`- [ ] step`) for each step. Tick each as you finish it, and write decisions in it with their reason. Read it again before going on: the user may have changed it.
- **A log** is one note tagged `log` that only grows. Append a line with the time for each thing done, instead of making a note for each.

## Never

- Never delete a note, share it, revoke a link or restore an old version unless the user asks. A shared note is public to whoever holds its link.
- Never write a password, token or key in a note, and never look for one.
- Never work around a `403 forbidden`. Your sign-in is narrow on purpose: tell the user which scope it names. They can widen it with `pad agent add <you> --scope <scope>`.
