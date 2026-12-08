---
name: scratchpad
description: The user's personal scratchpad (notes shared between the user and AI agents). Use when the user says "remember", "note this", "jot down", "save to my scratchpad/pad/notes", asks what they wrote about something, refers to a note, TODO or idea they saved earlier, or when a long task deserves a progress log. Also use to look up context before asking the user to repeat themselves.
---

# Scratchpad

An API-first scratchpad the user reads and writes from a PWA and the `pad` CLI; you use the same API.

## How to access it (in order of preference)

1. **MCP tools** `scratchpad_search`, `scratchpad_get`, `scratchpad_links` (backlinks and outgoing `[[links]]`), `scratchpad_create`, `scratchpad_append`, `scratchpad_update`, `scratchpad_replace`, `scratchpad_history`, `scratchpad_revision` (read one past revision whole), `scratchpad_restore_revision` (restore an earlier revision, only when asked), `scratchpad_diff`, `scratchpad_activity` (read-only log of all writes), `scratchpad_tags`, `scratchpad_pins`, `scratchpad_pin`/`scratchpad_unpin` (only when asked), `scratchpad_delete` (to Recently deleted for 30 days: `scratchpad_trash` lists it, `scratchpad_restore` brings it back); `scratchpad_views` lists the user's saved searches (pass a view's `query` to `scratchpad_search`) and `scratchpad_save_view` saves one (a name in use is refused, never overwritten), `scratchpad_update_view` renames one or changes its query, layout (null: each device's choice) or `options` (a merge patch: a board's `groupBy` columns and `hideNone`, a table's `sort`; a `groupBy` naming its `by` replaces the old one), `scratchpad_duplicate_view` copies one, `scratchpad_delete_view` and `scratchpad_restore_view` by name, all only when the user asks. `scratchpad_shares` lists the notes shared by public link; `scratchpad_share_preview` checks a note's link and what `embeds`/`links` would expose without sharing anything; `scratchpad_share` makes a read-only link anyone can open without the token (`embeds`/`links` also share the notes its views show or it links to), and `scratchpad_unshare` revokes one: both only when the user asks, since a shared note is public to whoever holds its link.
2. **CLI** via Bash when MCP is unavailable: `pad ls [query] --json`, `pad show <id> [--rev <n>] --json`, `pad links <id> [--json]`, `pad revert <id> <rev> [--if-match <updated_at>]`, `pad add "text" --tag x`, `echo "text" | pad append <id>`, `pad replace <id> [--all] [--if-match <updated_at>] -- "old text" "new text"` (flags before `--`), `pad set <id> --kind reference`, `pad set <id> --add-tag x --remove-tag y` (from its current tags, refused if it changed meanwhile), `pad set <id> --file body.md` (or `--body "…"`, or `--file -` for stdin, which `pad set` reads only then: a whole new body, with any metadata flags, in one revision; `--if-match <updated_at>` guards it), `pad show --body <id>` (the raw markdown), `pad share <id> --preview` (preview without sharing). `pad` writes as `PAD_AUTHOR`, which the installer sets for agents that have a setting for it, else as `human`.
3. **HTTP** as a last resort: see `pad status` for the base URL, `GET <url>/llms.txt` for the API summary.

MCP writes are recorded under the name your client gives itself, normalized (`claude-code`, `codex-cli`), unless the server sets `PAD_AUTHOR`; `author:agent` finds every agent's notes, `author:<name>` one agent's.

## Conventions

- **Search before creating.** If a relevant note exists, `append` or `update` it instead of making a duplicate.
- **Titles:** short and specific. The first line of the body becomes the title if you omit one.
- **Tags:** lowercase, kebab-case. Use the project/repo name as a tag for project notes (e.g. `my-scratchpad`), plus a type when useful: `todo`, `idea`, `decision`, `log`, `snippet`.
- **Kinds:** `note` (default) for anything used once or finished: to-dos, learnings, logs. `reference` for reusable rules to check work against: best practices, principles, checklists. A use case is a tag, not a kind: a launch checklist is `reference` + `#checklist #launch`. Search with operators: `kind:reference #launch`, `author:human` / `author:agent` (who created it); `scratchpad_search` also takes `author`.
- **Links:** write `[[Note title]]` (or `[[id]]`) in a body to link another note; the user follows it in the PWA, and `scratchpad_links` / `pad links <id>` show which notes link to one (backlinks) and which notes it links to. Check `scratchpad_links` before deleting a note; when renaming a note, pass `update_links: true` to `scratchpad_update` (or `--update-links` to `pad set` / `pad edit`) to update links to the old title.
- **Embedded views:** a fenced block ` ```pad-view ` with `query: #todo` (or `view: <saved view's name>`), and optionally `layout:` (list, grid, table, board, pages) and `limit: 10`, shows that search's notes live inside a note in the PWA, in the app's own layout; a board takes `group: status:` (a tag prefix, `tags` or `checklist`) and `columns: todo, doing, later, done` (a `status:` board without `columns` gets those); `none: hide` leaves out its column for notes in none, and `sort: title desc` orders a table. Elsewhere it reads as code. Useful for a dashboard page the user asks for.
- **Pages:** notes nest. A note's `parent_id` is the page it is under (`subpages` counts what is under it). When the user keeps a page for a project or topic, file related notes under it (`parent_id` on `scratchpad_create`, `pad add … --parent <id>`) rather than leaving them loose; `scratchpad_search` with `parent` lists a page's notes (`pad ls --parent <id>`).
- **Changing part of a note:** to change a few lines of a long note (tick a checklist item, fix a line of a log), use `scratchpad_replace` with the exact old text, made unique with a line around it, rather than sending the whole body to `scratchpad_update`: all its edits apply or none do, and the error names the one that failed. Pass `if_match` (the `updated_at` you read) to either, so a change the user made meanwhile is refused (412) rather than overwritten: read the note again and redo the edit.
- **Logs:** for multi-step work, create one note tagged `log` and `append` timestamped lines (`2026-09-23 14:02 — migrated schema`) rather than creating many notes.
- **History:** every change is kept. Before reworking a note you touched earlier, `scratchpad_diff` with `since` = the `updated_at` you last saw shows what the user changed meanwhile (`pad diff <id> --since …`); `scratchpad_history` lists who changed it when.
- **Never delete** unless the user explicitly asks. Never store secrets (API keys, passwords, tokens) in notes.
- Mention the note id/title when you save something so the user can find it.

## If the server is unreachable

Tell the user and suggest `pad status`; locally it runs as `systemctl --user start scratchpad`, and a deployed instance is selected with `pad login <url> <token>`.
