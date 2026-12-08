# What each client can do

Every client reaches the scratchpad through the HTTP API, and each has the same features through the same logic: the PWA (`src/web/`), `pad` (`src/cli/`), the MCP server (`src/mcp/`), and, for views, a note's `pad-view` block (`src/shared/embeds.ts`). Logic that decides something (a merge, a name, a default) lives once, on the server or in `src/shared/`, never once per client.

A client that deliberately can't do something says so here, in its cell: **No**, then why. A difference that isn't in these tables is a bug. `test/clients.test.ts` reads them: every view endpoint in `openapi.json` has a row, each `pad` command and MCP tool named exists, and every view option has a row whose `pad-view` key sets it.

## Notes

Replacing text in a note (`POST /api/notes/{id}/replace`: `pad replace`, MCP `scratchpad_replace`) has no control of its own in the PWA, deliberately: there a person edits the body itself, which makes the same change, and the editor's own merge (`src/shared/diff/merge.ts`) keeps another device's edit. `If-Match` (a note's `updated_at`) guards every write to a live note: the PWA's saves, `if_match` on `scratchpad_update`, `scratchpad_replace`, `scratchpad_append` and `scratchpad_delete`, `--if-match` on `pad set`, `pad replace`, `pad append` and `pad rm`, and `pad edit` (always, from the version it opened). The PWA sends no `If-Match` on delete (and has no append), deliberately: its outbox may send a delete later, offline, and an agent's line added meanwhile shouldn't turn the person's own delete into a 412; a delete only moves the note to Recently deleted.

Adding or removing a few tags (`pad set --add-tag`/`--remove-tag`, from the note's tags as `editTags` in `src/shared/tags.ts` computes them, with `If-Match`) has no MCP parameter of its own, deliberately: an agent already holds the note it read and sends `scratchpad_update` the whole list with `if_match`, which is the same write; in a shell, building that list by hand is what the flags save. The PWA edits tags in the editor. `pad show --body` (the raw markdown, for pipes) is the body field that MCP's and the API's JSON already carry.

A past revision read whole (`GET /api/notes/{id}/revisions/{rev}`) is only in the PWA, where History shows it rendered (**Read**, beside **Diff**), shows it with what it changed marked (**Changes**) and restores it. `pad` and MCP list a note's revisions and what each changed (`pad history`, `pad diff`, `scratchpad_history`, `scratchpad_diff`), but can't print a revision whole or restore one: not built yet, as reading one whole is for reviewing it before a restore, which only the PWA offers.

A note's links, each with the note it names or none (`GET /api/notes/{id}/links`), show in the PWA's Read view: a link to a note nobody has yet is drawn missing. `pad` and MCP have no command or tool for it, deliberately: an agent reads the endpoint, and the server resolves the links for every client alike.

## The server

Which build the server is (`GET /api/health`, `version`): `pad status` prints it, and the PWA shows it in Settings, About, beside its own build (also in its footer), Bun's and the formats' versions. MCP has no tool for it, deliberately: it says nothing about notes, and an agent that needs it asks `pad status` or the endpoint.

## Views

| Feature                                         | API                            | PWA                                                                        | `pad`                               | MCP                                                                       | `pad-view` block                                                                  |
| ----------------------------------------------- | ------------------------------ | -------------------------------------------------------------------------- | ----------------------------------- | ------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| List the saved views                            | `GET /api/views`               | the chips above the list                                                   | `pad views`                         | `scratchpad_views`                                                        | n/a: a block shows one view, by `view: <name>`                                    |
| Save a search as a view                         | `POST /api/views`              | Save this search                                                           | `pad views add`                     | `scratchpad_save_view`                                                    | n/a: a block's `query:` is its own search                                         |
| Rename it, change its search, layout or options | `PATCH /api/views/{id}`        | the view's menu (Rename…, Change search…, Layout) and the layout's pickers | `pad views rename`, `pad views set` | `scratchpad_update_view`                                                  | n/a: `layout:` and the options below change what that block shows, never the view |
| Duplicate it                                    | `POST /api/views/{id}/copy`    | the view's menu: Duplicate                                                 | `pad views copy`                    | `scratchpad_duplicate_view`                                               | n/a                                                                               |
| Delete it, to Recently deleted                  | `DELETE /api/views/{id}`       | the view's menu: Delete view…                                              | `pad views rm`                      | `scratchpad_delete_view`                                                  | n/a                                                                               |
| Restore it from Recently deleted                | `POST /api/views/{id}/restore` | Undo; Settings, Recently deleted                                           | `pad trash restore`                 | `scratchpad_restore_view`                                                 | n/a                                                                               |
| Delete it for good                              | `DELETE /api/trash/views/{id}` | Settings, Recently deleted                                                 | `pad trash purge`                   | **No**: ending something for good is the person's to do, never an agent's | n/a                                                                               |

A view's layout can be cleared, back to each device's choice, everywhere: "Each device's choice" in the PWA's Layout menu, `pad views set --layout none`, and `layout: null` in MCP.

## View options

How a view is shown (`options` on a view, `LAYOUT_OPTIONS` in `src/shared/domain.ts`). `pad` (`--options`) and MCP (`options`) take any of them as a merge patch, merged as the server merges it (`mergeViewOptions` in `src/shared/layouts.ts`: a `groupBy` that names its `by` replaces the old one, as Kubernetes' `retainKeys` does; one without `by` merges, over the default status board when the view had none; everything else is RFC 7396).

| Option             | PWA                                          | `pad-view` block |
| ------------------ | -------------------------------------------- | ---------------- |
| `sort.by`          | a table's column headers                     | `sort:`          |
| `sort.desc`        | a column header pressed again                | `sort:`          |
| `groupBy.by`       | the board's Columns picker                   | `group:`         |
| `groupBy.prefix`   | the board's Columns picker                   | `group:`         |
| `groupBy.columns`  | the board's Columns picker                   | `columns:`       |
| `groupBy.tags`     | the board's Columns picker                   | `columns:`       |
| `groupBy.hideNone` | the board's Columns picker: Show "No status" | `none:`          |
