# What each client can do

Every client reaches the scratchpad through the HTTP API, and each has the same features through the same logic: the PWA (`src/web/`), `pad` (`src/cli/`), the MCP server (`src/mcp/`), and, for views, a note's `pad-view` block (`src/shared/embeds.ts`). Logic that decides something (a merge, a name, a default, which fields a restored revision writes) lives once, on the server or in `src/shared/`, never once per client.

A client that deliberately can't do something (or has an open issue to add it) says so here, in its cell: **No**, then why. A difference that isn't in these tables is a bug. `test/clients.test.ts` reads them: every endpoint in `openapi.json` has a row, every `pad` command (and any `--flag` it names) and MCP tool named exists, every MCP tool is documented, and every view option has a row whose `pad-view` key sets it.

## Notes

| Feature                                  | API                             | PWA                                                                                                                | `pad`                       | MCP                         |
| ---------------------------------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------ | --------------------------- | --------------------------- |
| List or search notes                     | `GET /api/notes`                | the list, search box, saved views, subpages                                                                        | `pad ls`                    | `scratchpad_search`         |
| Create a note                            | `POST /api/notes`               | New note, New subpage, following a missing `[[link]]`                                                              | `pad add`                   | `scratchpad_create`         |
| Read a note                              | `GET /api/notes/{id}`           | Read and Write views                                                                                               | `pad show`                  | `scratchpad_get`            |
| Update title, body, tags, kind or page   | `PATCH /api/notes/{id}`         | editor saves, ticking checkboxes, Move under page                                                                  | `pad set`, `pad edit`       | `scratchpad_update`         |
| Append text to a note                    | `POST /api/notes/{id}/append`   | **No**: a person edits the body directly                                                                           | `pad append`                | `scratchpad_append`         |
| Replace exact text in a note's body      | `POST /api/notes/{id}/replace`  | **No**: a person edits the body directly, and the editor's merge (`src/shared/diff/merge.ts`) keeps another's edit | `pad replace`               | `scratchpad_replace`        |
| Delete a note, to Recently deleted       | `DELETE /api/notes/{id}`        | the editor's menu: Delete                                                                                          | `pad rm`                    | `scratchpad_delete`         |
| List notes linking to a note (backlinks) | `GET /api/notes/{id}/backlinks` | "Linked from" below a note                                                                                         | **No**: not built yet (#98) | **No**: not built yet (#98) |
| Resolve a note's own `[[links]]`         | `GET /api/notes/{id}/links`     | Read view draws missing links                                                                                      | **No**: not built yet (#98) | **No**: not built yet (#98) |
| List tags with usage counts              | `GET /api/tags`                 | tag chips, tag picker, search suggestions                                                                          | `pad tags`                  | `scratchpad_tags`           |
| List pinned notes                        | `GET /api/pins`                 | Pinned section on the home page                                                                                    | `pad pins`                  | `scratchpad_pins`           |
| Pin a note                               | `PUT /api/pins/{id}`            | Pin button in the editor                                                                                           | `pad pin`                   | `scratchpad_pin`            |
| Unpin a note                             | `DELETE /api/pins/{id}`         | Unpin button in the editor or Pinned section                                                                       | `pad unpin`                 | `scratchpad_unpin`          |

`If-Match` (a note's `updated_at`) guards every write to a live note: the PWA's saves, `if_match` on `scratchpad_update`, `scratchpad_replace`, `scratchpad_append`, `scratchpad_restore_revision` and `scratchpad_delete`, `--if-match` on `pad set`, `pad replace`, `pad append`, `pad revert` and `pad rm`, and `pad edit` (always, from the version it opened). A no-op `PATCH` or `replace` keeps `updated_at` and records no revision, so it never trips another client's `If-Match`. The PWA sends no `If-Match` on delete, deliberately: its outbox may send a delete later, offline, and an agent's line added meanwhile shouldn't turn the person's own delete into a 412; a delete only moves the note to Recently deleted.

Adding or removing a few tags (`pad set --add-tag`/`--remove-tag`, from the note's tags as `editTags` in `src/shared/tags.ts` computes them, with `If-Match`) has no MCP parameter of its own, deliberately: an agent already holds the note it read and sends `scratchpad_update` the whole list with `if_match`, which is the same write; in a shell, building that list by hand is what the flags save. The PWA edits tags in the editor. `pad show --body` (the raw markdown, for pipes) is the body field that MCP's and the API's JSON already carry.

## History

| Feature                    | API                                                            | PWA                           | `pad`            | MCP                           |
| -------------------------- | -------------------------------------------------------------- | ----------------------------- | ---------------- | ----------------------------- |
| List a note's revisions    | `GET /api/notes/{id}/revisions`                                | History panel                 | `pad history`    | `scratchpad_history`          |
| Read a past revision whole | `GET /api/notes/{id}/revisions/{rev}`                          | History: Read, Changes        | `pad show --rev` | `scratchpad_revision`         |
| Diff two revisions         | `GET /api/notes/{id}/diff`                                     | History: Diff, Changes        | `pad diff`       | `scratchpad_diff`             |
| Restore a past revision    | `GET /api/notes/{id}/revisions/{rev}`, `PATCH /api/notes/{id}` | History: Restore this version | `pad revert`     | `scratchpad_restore_revision` |
| List writes (activity log) | `GET /api/activity`                                            | **No**: not built yet (#30)   | `pad activity`   | `scratchpad_activity`         |

Restoring a past revision reads it and writes back its `title`, `body`, `tags` and `kind` (`revisionContent` in `src/shared/revisions.ts`), keeping the note's page (`parent_id`) and recording a new revision so history is never erased.

## Recently deleted

| Feature                             | API                            | PWA                              | `pad`               | MCP                                                                       |
| ----------------------------------- | ------------------------------ | -------------------------------- | ------------------- | ------------------------------------------------------------------------- |
| List Recently deleted               | `GET /api/trash`               | Settings, Recently deleted       | `pad trash`         | `scratchpad_trash`                                                        |
| Restore a deleted note              | `POST /api/notes/{id}/restore` | Undo; Settings, Recently deleted | `pad trash restore` | `scratchpad_restore`                                                      |
| Delete a note in the trash for good | `DELETE /api/trash/notes/{id}` | Settings, Recently deleted       | `pad trash purge`   | **No**: ending something for good is the person's to do, never an agent's |

Restoring and permanently deleting saved views from Recently deleted are in [Views](#views) below (`pad trash restore`, `pad trash purge`, `scratchpad_restore_view`).

## Shares

| Feature                                 | API                            | PWA                                                              | `pad`                                                                       | MCP                                                                              |
| --------------------------------------- | ------------------------------ | ---------------------------------------------------------------- | --------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| List shared notes                       | `GET /api/shares`              | Settings, Shared notes                                           | `pad shares`                                                                | `scratchpad_shares`                                                              |
| Preview what sharing a note will expose | `GET /api/notes/{id}/share`    | Share dialog (existing link and candidate embedded/linked notes) | `pad share --preview`                                                       | `scratchpad_share_preview`                                                       |
| Share a note by read-only link          | `POST /api/notes/{id}/share`   | Share dialog: Create link / Share them too                       | `pad share`                                                                 | `scratchpad_share`                                                               |
| Revoke a note's share link              | `DELETE /api/notes/{id}/share` | Share dialog / Settings, Shared notes: Stop sharing              | `pad unshare`                                                               | `scratchpad_unshare`                                                             |
| Read a shared note as a visitor         | `GET /api/shared/{token}`      | public page `/s/<token>`                                         | **No**: unauthenticated visitor link; the owner reads notes with `pad show` | **No**: unauthenticated visitor link; an agent reads notes with `scratchpad_get` |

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

## Data and the server

| Feature                               | API                       | PWA                                                             | `pad`                                                                                                     | MCP                                                                                |
| ------------------------------------- | ------------------------- | --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Export notes as a JSON archive        | `GET /api/export`         | Settings, Data: Export all; list footer: Export all / these     | `pad export`                                                                                              | **No**: bulk archive download is for a person or script, not an agent tool call    |
| Check import format and size limit    | `GET /api/import`         | Settings, Data (checks size before uploading)                   | **No**: `pad import` sends straight to `POST /api/import`, which answers `413 payloadTooLarge` if too big | **No**: bulk archive import is for a person or script, not an agent tool call      |
| Import a JSON archive                 | `POST /api/import`        | Settings, Data: Import…                                         | `pad import`                                                                                              | **No**: bulk archive import is for a person or script, not an agent tool call      |
| List scheduled backups                | `GET /api/backups`        | **No**: operator disaster-recovery endpoint (`docs/backups.md`) | **No**: operator disaster-recovery endpoint, read with `curl` or `aws s3` (`docs/backups.md`)             | **No**: operator backups are never an agent's to inspect or restore                |
| Download a scheduled backup           | `GET /api/backups/{name}` | **No**: operator disaster-recovery endpoint (`docs/backups.md`) | **No**: operator disaster-recovery endpoint, read with `curl` or `aws s3` (`docs/backups.md`)             | **No**: operator backups are never an agent's to download                          |
| Check server health and build version | `GET /api/health`         | Settings, About (and footer)                                    | `pad status`                                                                                              | **No**: says nothing about notes; an agent that needs it asks `pad status` or HTTP |
