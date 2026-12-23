# What each client can do

Every client uses the HTTP API and shares server/`src/shared/` logic: PWA (`src/web/`), `pad` (`src/cli/`), MCP (`src/mcp/`), connected apps (Raycast in `integrations/apps/raycast/`, see [Apps](#apps)), and `pad-view` blocks (`src/shared/embeds.ts` v1, `src/shared/components.ts` v2 TOML).

Deliberate omissions say `**No**: <reason>`. Any undocumented difference is a bug. `test/clients.test.ts` checks every `openapi.json` endpoint, `pad` command/flag, MCP tool, Raycast API method (invoked against a spy to confirm its real `METHOD /path`), and `pad-view` option against these tables.

## Notes

| Feature                                    | API                                 | PWA                                                                                        | `pad`                                                  | MCP                                                                 | Raycast                     |
| ------------------------------------------ | ----------------------------------- | ------------------------------------------------------------------------------------------ | ------------------------------------------------------ | ------------------------------------------------------------------- | --------------------------- |
| List/search notes                          | `GET /api/notes`                    | list, search, saved views, subpages, `pages=true`, `space=`, `sort=`, Include records      | `pad ls`, `pad ls --space`, `pad ls --sort`            | `scratchpad_search` (space, sort, offset, records)                  | `listNotes`                 |
| Totals of a search (formulas)              | `GET /api/totals`                   | table footer, board/section headers, `pad-total`, `pad-progress`, `pad-chart`, `pad-view`  | `pad totals`                                           | `scratchpad_totals`                                                 | **No**: opens in PWA        |
| Formula `history("this", …)` (`this=`)     | `GET /api/totals`, `GET /api/notes` | note blocks, shared page                                                                   | **No**: reads no note blocks; pass id/title            | **No**: reads no note blocks; pass id/title                         | **No**: opens in PWA        |
| Find note by id or exact title             | `GET /api/notes/named`              | `pad-form` `into`, `pad-history`/`pad-chart` `from`                                        | `pad form`                                             | `scratchpad_submit_form`                                            | **No**: opens in PWA        |
| Count search results                       | `GET /api/notes/count`              | saved view counts in rail                                                                  | `pad ls --count`                                       | `scratchpad_count`                                                  | **No**: opens in PWA        |
| Create a note                              | `POST /api/notes`                   | New note/subpage, missing `[[link]]`, `pad-form` (outbox), New from template (local clock) | `pad add`, `pad form`, `pad add --template`            | `scratchpad_create` (client id, template), `scratchpad_submit_form` | `createNote`                |
| Read a note                                | `GET /api/notes/{id}`               | Read/Write views                                                                           | `pad show`                                             | `scratchpad_get`                                                    | `getNote`                   |
| Update title, body, tags, or page          | `PATCH /api/notes/{id}`             | editor saves, checkboxes, Move under page                                                  | `pad set`, `pad edit`                                  | `scratchpad_update`                                                 | `updateNote`                |
| Append text                                | `POST /api/notes/{id}/append`       | **No**: person edits body directly                                                         | `pad append`                                           | `scratchpad_append`                                                 | **No**: edits body directly |
| Replace exact text                         | `POST /api/notes/{id}/replace`      | **No**: person edits directly; editor merge (`src/shared/diff/merge.ts`) keeps other edits | `pad replace`                                          | `scratchpad_replace`                                                | **No**: edits body directly |
| Delete to Recently deleted                 | `DELETE /api/notes/{id}`            | editor menu: Delete                                                                        | `pad rm`                                               | `scratchpad_delete`                                                 | `deleteNote`                |
| Backlinks                                  | `GET /api/notes/{id}/backlinks`     | "Linked from" below note                                                                   | `pad links`                                            | `scratchpad_links`                                                  | **No**: opens in PWA        |
| Outgoing `[[links]]`                       | `GET /api/notes/{id}/links`         | missing links in Read view                                                                 | `pad links`                                            | `scratchpad_links`                                                  | **No**: opens in PWA        |
| Preview rename link updates                | `GET /api/notes/{id}/links/rename`  | "Update links" prompt after rename                                                         | **No**: `--update-links` rewrites on save; `pad links` | **No**: `update_links` rewrites on save; `scratchpad_links`         | `previewLinkRename`         |
| Update `[[links]]` on rename               | `POST /api/notes/{id}/links/rename` | "Update links" prompt after rename                                                         | `pad edit --update-links`, `pad set --update-links`    | `scratchpad_update`                                                 | `renameLinks`               |
| List tags with counts                      | `GET /api/tags`                     | tag chips/picker, search suggestions                                                       | `pad tags`                                             | `scratchpad_tags`                                                   | `listTags`                  |
| List properties (names, types, values)     | `GET /api/properties`               | property rows & value suggestions                                                          | `pad properties`                                       | `scratchpad_properties`                                             | **No**: opens in PWA        |
| List note components (TOML fields/samples) | `GET /api/components`               | **No**: reads `src/shared/components.ts` directly                                          | `pad components`                                       | `scratchpad_components`                                             | **No**: opens in PWA        |
| Read one component                         | `GET /api/components/{name}`        | **No**: reads `src/shared/components.ts` directly                                          | `pad components`                                       | `scratchpad_components`                                             | **No**: opens in PWA        |
| Find documentation pages                   | `GET /api/docs`                     | **No**: not in the app yet                                                                 | `pad docs`, `pad docs search`                          | `scratchpad_docs`                                                   | **No**: opens in PWA        |
| Read a documentation page                  | `GET /api/docs/{name}`              | **No**: not in the app yet                                                                 | `pad docs show`                                        | `scratchpad_docs`                                                   | **No**: opens in PWA        |
| List Spaces (`kind:space`)                 | `GET /api/spaces`                   | Home (`/`) Spaces section                                                                  | `pad spaces`                                           | `scratchpad_spaces`                                                 | **No**: opens in PWA        |
| List templates (`kind:template`)           | `GET /api/templates`                | New menu template picker                                                                   | `pad templates`                                        | `scratchpad_templates`                                              | **No**: opens in PWA        |
| List recurring notes (`every:` + `next:`)  | `GET /api/recurring`                | schedule line under tags (also shows ended after `until:`; API/others list active only)    | `pad recurring`                                        | `scratchpad_recurring`                                              | **No**: opens in PWA        |
| Create due recurring notes now             | `POST /api/recurring/run`           | **No**: server runs at boot & hourly; use Create now per note                              | `pad recurring run`                                    | **No**: server runs automatically; agents don't force schedules     | **No**: opens in PWA        |
| Create one recurring note now              | `POST /api/recurring/{id}/run`      | schedule line: Create now                                                                  | `pad recurring now`                                    | **No**: use `scratchpad_create`                                     | **No**: opens in PWA        |
| Skip next recurring date                   | `POST /api/recurring/{id}/skip`     | schedule line: Skip next                                                                   | `pad recurring skip`                                   | **No**: edit `next:` via `scratchpad_update`                        | **No**: opens in PWA        |
| List pins                                  | `GET /api/pins`                     | Pinned in All notes (`/notes`), pinned Spaces first on Home (`/`)                          | `pad pins`                                             | `scratchpad_pins`                                                   | `listPins`                  |
| Pin a note                                 | `PUT /api/pins/{id}`                | Pin button in editor                                                                       | `pad pin`                                              | `scratchpad_pin`                                                    | `pinNote`                   |
| Unpin a note                               | `DELETE /api/pins/{id}`             | Unpin button in editor/Pinned                                                              | `pad unpin`                                            | `scratchpad_unpin`                                                  | `unpinNote`                 |

- **Roles (`src/shared/roles.ts`):** `kind:space` = Space (bare `#space` is just a tag); `kind:template` = template (`{{date}}`, `{{time}}`, `{{datetime}}`, `{{title}}`; checkboxes show no progress); `kind:records` = records page (descendants hidden from everyday lists/trees/recent/counts unless searched with words/tag/author/`in:`, saved view, or `records=true`; totals and export always include them). PWA menus toggle `kind:template` and `kind:records`; Properties drawer edits `kind`.
- **Components:** without a name, `scratchpad_components` answers only what each component is for, so an agent's context isn't filled with fields it won't use; the API and `pad components` answer the whole catalog.
- **Time zone (`tz`):** relative dates (`#due<today`) and formulas use client `tz` — device zone (overridable in Settings › Dates or `--tz` on `pad ls`/`export`/`share`), or MCP `tz` (default UTC).
- **`If-Match` (`updated_at`):** guards live-note writes everywhere (`if_match` in MCP, `--if-match` in `pad`, always on `pad edit`, always on Raycast `updateNote`/`deleteNote`/`renameLinks`). No-op `PATCH`/`replace` keeps `updated_at` and adds no revision. PWA omits `If-Match` on delete so offline outbox deletes move to Trash without `412`.
- **CLI helpers:** `pad set --add-tag`/`--remove-tag` uses `editTags` (`src/shared/tags.ts`) with `If-Match` (MCP sends whole tag list via `scratchpad_update`). `pad show --body` prints raw markdown for pipes.

## History

| Feature                | API                                                            | PWA                                   | `pad`                    | MCP                                                                     | Raycast              |
| ---------------------- | -------------------------------------------------------------- | ------------------------------------- | ------------------------ | ----------------------------------------------------------------------- | -------------------- |
| List revisions         | `GET /api/notes/{id}/revisions`                                | History panel                         | `pad history`            | `scratchpad_history`                                                    | **No**: opens in PWA |
| Property history       | `GET /api/notes/{id}/properties/{name}/history`                | `pad-history` / `pad-chart` blocks    | `pad history --property` | `scratchpad_property_history`                                           | **No**: opens in PWA |
| Read revision          | `GET /api/notes/{id}/revisions/{rev}`                          | History: Read, Changes                | `pad show --rev`         | `scratchpad_revision`                                                   | **No**: opens in PWA |
| Diff two revisions     | `GET /api/notes/{id}/diff`                                     | History: Diff, Changes                | `pad diff`               | `scratchpad_diff`                                                       | **No**: opens in PWA |
| Restore revision       | `GET /api/notes/{id}/revisions/{rev}`, `PATCH /api/notes/{id}` | History: Restore this version         | `pad revert`             | `scratchpad_restore_revision`                                           | **No**: opens in PWA |
| List writes (activity) | `GET /api/activity`                                            | Agents (`/agents`, agent writes only) | `pad activity`           | `scratchpad_activity`                                                   | **No**: opens in PWA |
| Count writes           | `GET /api/activity/count`                                      | rail badge beside Agents              | `pad activity --count`   | **No**: agents list via `scratchpad_activity`                           | **No**: opens in PWA |
| Inspect one write      | `GET /api/activity/{id}`                                       | Agents: opened change                 | `pad activity show`      | **No**: use `scratchpad_diff` or `scratchpad_activity`                  | **No**: opens in PWA |
| Mark reviewed          | `POST /api/activity/reviewed`                                  | Agents: Mark reviewed                 | `pad activity review`    | **No**: reviewing agent edits is for the person                         | **No**: opens in PWA |
| Revert writes          | `POST /api/activity/revert`                                    | Agents: Revert                        | `pad activity revert`    | **No**: agents undo own writes with restore/delete tools, not as person | **No**: opens in PWA |

- Restoring writes back `title`, `body`, `tags` (`revisionContent`, `src/shared/revisions.ts`), keeps `parent_id`, and records a new revision.
- Attribution (`client`, `caller`, `model`; [http.md](http.md#who-and-where-from)) filters via `client:`/`caller:`/`model:` (plus `--client`/`--caller`/`--model` on `pad ls`/`export`/`activity` and matching MCP args). Agents set model via `--model`/`PAD_MODEL` or MCP `model`.
- Sessions group one author + client + caller + model with ≤30 min gaps (`sessionsOf`, `src/shared/activity.ts`). CLI/MCP group the fetched slice; PWA fetches the full session before reviewing/undoing.

## Signing in

PWA uses a session cookie; `pad`, MCP, scripts, and apps send bearer tokens (OAuth or `PAD_TOKEN`). Local agents use narrow OAuth grants in `~/.config/scratchpad/agents/<name>.json` ([agents.md](agents.md#each-agents-own-sign-in)); credential rules: [tokens.md](tokens.md). Grants/tokens are capped to the owner's role (`scopes ∩ role.scopes`). Migrating instances: `pad export` → `pad import` (or Account & access › Data & backups) → reconnect clients.

| Feature                     | API                                                                                                              | PWA                                                    | `pad`                                  | MCP                                              | Raycast                                          |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ | -------------------------------------- | ------------------------------------------------ | ------------------------------------------------ |
| Sign in                     | `POST /api/session`                                                                                              | sign-in screen                                         | `pad login`, `pad login --token-stdin` | **No**: shares `pad` sign-in or configured token | **No**: uses OAuth                               |
| Current session & user      | `GET /api/session`                                                                                               | `useSessionUser` (role/account; `401` prompts sign-in) | **No**: no session                     | **No**: no session                               | **No**: no session                               |
| Sign out                    | `DELETE /api/session`                                                                                            | Account & access › Devices (`/account/devices`)        | **No**: no session                     | **No**: no session                               | **No**: no session                               |
| List devices                | `GET /api/sessions`                                                                                              | Account & access › Devices (`/account/devices`)        | **No**: managed from signed-in device  | **No**: person manages sessions                  | **No**: opens in PWA                             |
| Sign device out             | `DELETE /api/sessions/{id}`                                                                                      | Account & access › Devices (`/account/devices`)        | **No**: managed from signed-in device  | **No**: person manages sessions                  | **No**: opens in PWA                             |
| OAuth app sign-in           | `GET /.well-known/oauth-authorization-server`, `POST /oauth/register`, `POST /oauth/token`, `POST /oauth/revoke` | **No**: client-side protocol                           | `pad login` (loopback, PKCE)           | **No**: remote MCP only forwards tokens          | `discover`, `register`, `exchangeCode`, `revoke` |
| Verify OAuth token          | `GET /api/oauth/grant`                                                                                           | **No**: for token-forwarding servers                   | **No**: remote MCP only                | **No**: internal remote MCP check, not a tool    | **No**: remote MCP only                          |
| Approve OAuth sign-in       | `GET /api/oauth/authorization`, `POST /api/oauth/authorization`                                                  | consent screen                                         | **No**: apps cannot approve apps       | **No**: apps cannot approve apps                 | **No**: opens consent in browser                 |
| List connected apps         | `GET /api/oauth/grants`                                                                                          | Account & access › Connected apps (`/account/apps`)    | **No**: managed from signed-in device  | **No**: person manages connected apps            | **No**: opens in PWA                             |
| Revoke connected app        | `DELETE /api/oauth/grants/{id}`                                                                                  | Account & access › Connected apps (`/account/apps`)    | **No**: managed from signed-in device  | **No**: person manages connected apps            | **No**: opens in PWA                             |
| Manage trusted redirects    | `GET /api/oauth/redirects`, `POST /api/oauth/redirects`, `DELETE /api/oauth/redirects/{id}`                      | Account & access › Connected apps (`/account/apps`)    | **No**: managed from signed-in device  | **No**: person manages trusted redirects         | **No**: opens in PWA                             |
| First-run status            | `GET /api/auth/status`                                                                                           | sign-in screen                                         | **No**: browser setup flow             | **No**: browser setup flow                       | **No**: browser setup flow                       |
| Claim initial owner         | `POST /api/auth/setup`                                                                                           | first-run setup screen                                 | **No**: browser setup flow             | **No**: browser setup flow                       | **No**: browser setup flow                       |
| List users & roles          | `GET /api/users`, `GET /api/roles`                                                                               | Account & access › Members / Roles                     | **No**: admin UI only                  | **No**: person manages users                     | **No**: opens in PWA                             |
| Manage invites              | `GET /api/invites`, `POST /api/invites`, `DELETE /api/invites/{id}`                                              | Account & access › Invites                             | **No**: admin UI only                  | **No**: agents never create credentials          | **No**: opens in PWA                             |
| Preview/accept invite       | `GET /api/invites/preview`, `POST /api/invites/accept`                                                           | `/invite#<token>`                                      | **No**: browser onboarding flow        | **No**: browser onboarding flow                  | **No**: browser onboarding flow                  |
| Preview/accept by address   | `GET /api/invites/preview/{token}`, `POST /api/invites/{token}/accept`                                           | **No**: sends the secret in a header                   | **No**: browser onboarding flow        | **No**: browser onboarding flow                  | **No**: browser onboarding flow                  |
| Leave instance (self-exit)  | `DELETE /api/account`                                                                                            | Account & access › Account (`/account`)                | **No**: managed from signed-in device  | **No**: agents never delete accounts             | **No**: opens in PWA                             |
| Remove lower-ranked user    | `DELETE /api/users/{id}`                                                                                         | Account & access › Members (`/account/members`)        | **No**: admin UI only                  | **No**: agents never remove users                | **No**: opens in PWA                             |
| List personal access tokens | `GET /api/tokens`                                                                                                | Account & access › Access tokens (`/account/tokens`)   | `pad token list`                       | **No**: agents never manage credentials          | **No**: opens in PWA                             |
| Create personal token       | `POST /api/tokens`                                                                                               | Account & access › Access tokens (`/account/tokens`)   | `pad token create`                     | **No**: agents never create credentials          | **No**: opens in PWA                             |
| Revoke personal token       | `DELETE /api/tokens/{id}`                                                                                        | Account & access › Access tokens (`/account/tokens`)   | `pad token revoke`                     | **No**: agents never manage credentials          | **No**: opens in PWA                             |

## Recently deleted

| Feature               | API                            | PWA                    | `pad`               | MCP                                     | Raycast              |
| --------------------- | ------------------------------ | ---------------------- | ------------------- | --------------------------------------- | -------------------- |
| List Recently deleted | `GET /api/trash`               | Trash (`/trash`)       | `pad trash`         | `scratchpad_trash`                      | **No**: opens in PWA |
| Restore deleted note  | `POST /api/notes/{id}/restore` | Undo; Trash (`/trash`) | `pad trash restore` | `scratchpad_restore`                    | `restoreNote`        |
| Purge deleted note    | `DELETE /api/trash/notes/{id}` | Trash (`/trash`)       | `pad trash purge`   | **No**: permanent delete is person-only | **No**: opens in PWA |

Views in Recently deleted: see [Views](#views).

## Shares

| Feature                 | API                                | PWA                                   | `pad`                 | MCP                                        | Raycast              |
| ----------------------- | ---------------------------------- | ------------------------------------- | --------------------- | ------------------------------------------ | -------------------- |
| List shared notes       | `GET /api/shares`                  | Shared (`/shared`)                    | `pad shares`          | `scratchpad_shares`                        | **No**: opens in PWA |
| Preview share exposure  | `GET /api/notes/{id}/share`        | Share dialog                          | `pad share --preview` | `scratchpad_share_preview`                 | **No**: opens in PWA |
| Share by read-only link | `POST /api/notes/{id}/share`       | Share dialog: Create link / Share too | `pad share`           | `scratchpad_share`                         | `shareNote`          |
| Renew share link        | `POST /api/notes/{id}/share/renew` | Shared: Renew, on older links         | `pad share --renew`   | `scratchpad_renew_share`                   | **No**: opens in PWA |
| Revoke share link       | `DELETE /api/notes/{id}/share`     | Share dialog / Shared: Revoke         | `pad unshare`         | `scratchpad_unshare`                       | `unshareNote`        |
| Read as visitor         | `GET /api/shared/note`             | public `/s#<token>`                   | **No**: visitor link  | **No**: visitor link; use `scratchpad_get` | **No**: visitor link |
| Read by address         | `GET /api/shared/{token}`          | **No**: sends the secret in a header  | **No**: visitor link  | **No**: visitor link                       | **No**: visitor link |

## Views

| Feature                        | API                            | PWA                               | `pad`                               | MCP                                     | Raycast              | `pad-view` block                         |
| ------------------------------ | ------------------------------ | --------------------------------- | ----------------------------------- | --------------------------------------- | -------------------- | ---------------------------------------- |
| List saved views               | `GET /api/views`               | rail Views, Home strip            | `pad views`                         | `scratchpad_views`                      | `listViews`          | n/a: selects one by `view:`              |
| Save search as view            | `POST /api/views`              | Save this search                  | `pad views add`                     | `scratchpad_save_view`                  | **No**: opens in PWA | n/a: `query:` is local                   |
| Rename / edit search or layout | `PATCH /api/views/{id}`        | view menu, Columns & Sort pickers | `pad views rename`, `pad views set` | `scratchpad_update_view`                | **No**: opens in PWA | n/a: `layout:`/options affect block only |
| Duplicate view                 | `POST /api/views/{id}/copy`    | view menu: Duplicate              | `pad views copy`                    | `scratchpad_duplicate_view`             | **No**: opens in PWA | n/a                                      |
| Delete to Recently deleted     | `DELETE /api/views/{id}`       | view menu: Delete view…           | `pad views rm`                      | `scratchpad_delete_view`                | **No**: opens in PWA | n/a                                      |
| Restore view                   | `POST /api/views/{id}/restore` | Undo; Trash (`/trash`)            | `pad trash restore`                 | `scratchpad_restore_view`               | **No**: opens in PWA | n/a                                      |
| Purge view                     | `DELETE /api/trash/views/{id}` | Trash (`/trash`)                  | `pad trash purge`                   | **No**: permanent delete is person-only | **No**: opens in PWA | n/a                                      |

- Clear layout everywhere: "Each device's choice" (PWA), `pad views set --layout none`, `layout: null` (MCP).
- PWA's layout picker overrides layout locally per device (and `?view=…&layout=…`); `pad`/MCP update the saved view itself.

## View options

`LAYOUT_OPTIONS` (`src/shared/domain.ts`); `pad` (`--options`) and MCP (`options`) merge via `mergeViewOptions` (`src/shared/layouts.ts`: `groupBy` with `by` replaces wholesale per Kubernetes `retainKeys`; else RFC 7396).

| Option             | PWA                                | `pad-view` block |
| ------------------ | ---------------------------------- | ---------------- |
| `sort.by`          | Sort control, table headers        | `sort:`          |
| `sort.desc`        | Sort direction, header toggle      | `sort:`          |
| `groupBy.by`       | Columns picker                     | `group:`         |
| `groupBy.prefix`   | Columns picker                     | `group:`         |
| `groupBy.property` | Columns & Sections pickers (Month) | `group:`         |
| `groupBy.columns`  | Columns picker                     | `columns:`       |
| `groupBy.tags`     | Columns picker                     | `columns:`       |
| `groupBy.hideNone` | Columns picker: Show "No status"   | `none:`          |
| `groups.limit`     | Columns picker: At most            | `limit:`         |
| `groups.latest`    | Columns picker: Show latest        | `latest:`        |
| `rowsBy`           | Columns picker: Board rows         | `rows:`          |
| `tableColumns`     | Properties picker: Table columns   | `table_columns`  |
| `tableNarrow`      | Properties picker: On a phone      | `table_narrow`   |
| `properties`       | Properties picker                  | `properties`     |
| `highlight`        | Properties picker: Highlights      | `highlight`      |
| `totals`           | Properties picker: Totals          | `totals`         |
| `formulas`         | Properties picker: Formulas        | `formulas`       |

- TOML-only options (v1 `key: value` is closed): `table_columns`, `table_narrow` (`list`/`scroll`/`stacked` below 721 px), `properties`, `[[highlight]]` (`when`, `tone` `danger`|`warning`|`success`, `label`, optional `style` `chip`|`text`, `icon` `calendar`|`clock`|`alert`|`check`|`flag`; first match wins; skipped for `inDoneGroup`), `totals`, `formulas` (inputs live in `pad-input` blocks; see [formulas.md](formulas.md)).
- `groupBy` with `by: "month"` + date `property` writes `group = "month(date)"`. Block `tz` is not a view option: it pins relative-date zone for owners and visitors.

## Data and the server

| Feature                 | API                       | PWA                                                   | `pad`                                                             | MCP                                       | Raycast              |
| ----------------------- | ------------------------- | ----------------------------------------------------- | ----------------------------------------------------------------- | ----------------------------------------- | -------------------- |
| Export JSON archive     | `GET /api/export`         | Account & access › Data & backups; rail, for a search | `pad export`                                                      | **No**: bulk archive is for person/script | **No**: opens in PWA |
| Check import limit      | `GET /api/import`         | Data & backups (pre-upload check)                     | **No**: `POST /api/import` returns `413 payloadTooLarge`          | **No**: bulk archive is for person/script | **No**: opens in PWA |
| Import JSON archive     | `POST /api/import`        | Account & access › Data & backups                     | `pad import`                                                      | **No**: bulk archive is for person/script | **No**: opens in PWA |
| List backups            | `GET /api/backups`        | Account & access › Data & backups                     | `pad backups`                                                     | **No**: agents never access backups       | **No**: opens in PWA |
| Download backup         | `GET /api/backups/{name}` | Data & backups: Download                              | **No**: download via PWA, `curl`, or `aws s3` (`docs/backups.md`) | **No**: agents never download backups     | **No**: opens in PWA |
| Trigger backup snapshot | `POST /api/backups`       | Data & backups: Back up now (admin)                   | `pad backups run`                                                 | **No**: operator/admin action             | **No**: opens in PWA |
| Health & version        | `GET /api/health`         | Settings › About; rail                                | `pad status`                                                      | **No**: use `pad status` or HTTP          | **No**: opens in PWA |

- **Timeouts (`src/client/client.ts`):** `pad`/MCP abort after 30 s (10 min export/import); PWA has none (local cache + outbox retries).
- **Request id:** a failure of the server's (`5xx`) ends with the id that finds it in the log ([deployment.md](deployment.md#logs--builds)) in every client; `pad` and MCP show it on refusals too. `test/clients.test.ts` has each client in `CLIENTS` (`src/shared/operations.ts`) show it.
- **Locale:** PWA is `en` or `pt-BR` (incl. errors); `pad` is English (CLI keywords, Effect help, agent usage).
- **Links by id (`[[id|Title]]`):** PWA picker and MCP (`?links=id`) store ids; `pad` and manual typing store raw body text.

## The program itself

Local machine commands (no API endpoint):

| Feature              | PWA                                            | `pad`                                                                     | MCP                                                | Raycast                           |
| -------------------- | ---------------------------------------------- | ------------------------------------------------------------------------- | -------------------------------------------------- | --------------------------------- |
| Connect coding agent | **No**: browser cannot edit local home files   | `pad agent add`, `pad agent remove`, `pad agent list`                     | **No**: agents never configure or widen themselves | **No**: local CLI only            |
| Run stdio MCP server | **No**: spawned process                        | `pad mcp`                                                                 | **No**: it is the MCP server                       | **No**: spawned process           |
| Update program       | **No**: deploy updates PWA (toast on mismatch) | `pad update` (GitHub Releases, cached notice; [releases.md](releases.md)) | **No**: stdio updates with `pad`; HTTP via deploy  | **No**: updated separately in app |

## Apps

Connected apps live under `integrations/apps/<name>/` (own `package.json` and lockfile). Like the PWA, they act as the person (`author: human`, `pad_author=human`, `client:` normalized app name, no `caller`), expose the subset in the tables above, and open everything else in the PWA.

- **Integration rules:** import only `src/shared/` and `src/client/oauth.ts` (`test/architecture.test.ts`; tests in `test/integrations/`). Use `discover`/`register`/`exchangeCode`/`renewHeld`/`revoke` (`src/client/oauth.ts`, [http.md](http.md#signing-apps-in-with-oauth)), `ifMatchHeader` (`src/shared/versions.ts`), `readError` (`src/shared/errors.ts`) with `withRequestId` (`src/shared/operations.ts`), and only used scopes ([tokens.md](tokens.md#pick-the-narrowest-scopes)).
- **Errors & renewal:** `401` refreshes once under an app lock via `renewHeld` (re-auth on `invalid_grant`/`invalid_client`); `403` surfaces the missing scope and keeps input; `412` reloads the note. Custom redirect schemes require exact trust in **Account & access › Connected apps › Trusted redirect URIs** or `PAD_OAUTH_REDIRECTS` (loopback always works).

### Raycast (`integrations/apps/raycast/`)

Listed as **Scratchy** (macOS/Windows; US English only — Raycast has no localization). Commands, widget, and preferences: `integrations/apps/raycast/manifest.ts`; `SCOPES`, `CLIENT_NAME`, and `DEFAULT_URL`: `integrations/apps/raycast/src/client.ts`; `REDIRECT_URI` and Raycast OAuth/storage: `integrations/apps/raycast/src/api.ts`.

- **Dev install:** trust `REDIRECT_URI` (`raycast://oauth?package_name=Extension`) in **Connected apps › Trusted redirect URIs**, run `bun install` at root then `cd integrations/apps/raycast && bun install && bun run dev`, set **Scratchpad URL** in preferences, and approve consent in **Search Notes** as **You**. (`ray` CLI requires Node — the repo's sole exception to Bun-only tooling.)
- **Changing it:** edit `integrations/apps/raycast/manifest.ts` (never generated keys in `package.json`); `bun run dev`/`build` sync `package.json` and `raycast-env.d.ts` (commit both). Verify with `bun run build`, `bunx tsc --noEmit`, and root `bun run lint`.
