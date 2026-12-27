# How the clients work

Every client uses the HTTP API and shares the logic in the server, `src/modules/*/domain/` and `src/shared/`: PWA (`src/app/ui/` and each `ui/` folder), `pad` (`src/cli/`), MCP (`src/mcp/`), connected apps (Raycast in `integrations/apps/raycast/`, see [Apps](#apps)), and `pad-view` blocks (`src/modules/blocks/domain/embeds.ts` v1, `src/modules/blocks/domain/components.ts` v2 TOML).

What each one can do, feature by feature, and why one can't: [contracts/clients.toml](../contracts/clients.toml). What sets each option of a view: [contracts/view-options.toml](../contracts/view-options.toml). This page is how they behave beyond those lists.

## Notes

- **Roles (`src/modules/access/domain/roles.ts`):** `kind:space` = Space (bare `#space` is just a tag); `kind:template` = template (`{{date}}`, `{{time}}`, `{{datetime}}`, `{{title}}`; checkboxes show no progress); `kind:records` = records page (descendants hidden from everyday lists/trees/recent/counts unless searched with words/tag/author/`in:`, saved view, or `records=true`; totals and export always include them). PWA menus toggle `kind:template` and `kind:records`; Properties drawer edits `kind`.
- **Components:** without a name, `scratchpad_components` answers only what each component is for, so an agent's context isn't filled with fields it won't use; the API and `pad components` answer the whole catalog.
- **Time zone (`tz`):** relative dates (`#due<today`) and formulas use client `tz` — device zone (overridable in Settings › Dates or `--tz` on `pad ls`/`export`/`share`), or MCP `tz` (default UTC).
- **`If-Match` (`updated_at`):** guards live-note writes everywhere (`if_match` in MCP, `--if-match` in `pad`, always on `pad edit`, always on Raycast `updateNote`/`deleteNote`/`renameLinks`). No-op `PATCH`/`replace` keeps `updated_at` and adds no revision. PWA omits `If-Match` on delete so offline outbox deletes move to Trash without `412`.
- **CLI helpers:** `pad set --add-tag`/`--remove-tag` uses `editTags` (`src/modules/properties/domain/tags.ts`) with `If-Match` (MCP sends whole tag list via `scratchpad_update`). `pad show --body` prints raw markdown for pipes.

## History

- Restoring writes back `title`, `body`, `tags` (`revisionContent`, `src/modules/notes/domain/revisions.ts`), keeps `parent_id`, and records a new revision.
- Attribution (`client`, `caller`, `model`; [http.md](http.md#who-and-where-from)) filters via `client:`/`caller:`/`model:` (plus `--client`/`--caller`/`--model` on `pad ls`/`export`/`activity` and matching MCP args). Agents set model via `--model`/`PAD_MODEL` or MCP `model`.
- Sessions group one author + client + caller + model with ≤30 min gaps (`sessionsOf`, `src/modules/activity/domain/activity.ts`). CLI/MCP group the fetched slice; PWA fetches the full session before reviewing/undoing.

## Signing in

PWA uses a session cookie; `pad`, MCP, scripts, and apps send bearer tokens (OAuth or `PAD_TOKEN`). Local agents use narrow OAuth grants in `~/.config/scratchpad/agents/<name>.json` ([agents.md](agents.md#each-agents-own-sign-in)); credential rules: [tokens.md](tokens.md). Grants/tokens are capped to the owner's role (`scopes ∩ role.scopes`). Migrating instances: `pad export` → `pad import` (or Account & access › Data & backups) → reconnect clients.

## Shares

- A link's address (`private` or `standard`) is chosen with `address` in sharing and renewing: **Link previews** in the PWA (and **Keep link**, on an older one), `--address` in `pad`, `address` in MCP. Raycast doesn't ask, so its links are private.

## Views

- Clear layout everywhere: "Each device's choice" (PWA), `pad views set --layout none`, `layout: null` (MCP).
- PWA's layout picker overrides layout locally per device (and `?view=…&layout=…`); `pad`/MCP update the saved view itself.

## View options

`LAYOUT_OPTIONS` (`src/shared/domain/domain.ts`); `pad` (`--options`) and MCP (`options`) merge via `mergeViewOptions` (`src/modules/views/domain/layouts.ts`: `groupBy` with `by` replaces wholesale per Kubernetes `retainKeys`; else RFC 7396).

- TOML-only options (v1 `key: value` is closed): `table_columns`, `table_narrow` (`list`/`scroll`/`stacked` below 721 px), `properties`, `[[highlight]]` (`when`, `tone` `danger`|`warning`|`success`, `label`, optional `style` `chip`|`text`, `icon` `calendar`|`clock`|`alert`|`check`|`flag`; first match wins; skipped for `inDoneGroup`), `totals`, `formulas` (inputs live in `pad-input` blocks; see [formulas.md](formulas.md)).
- `groupBy` with `by: "month"` + date `property` writes `group = "month(date)"`. Block `tz` is not a view option: it pins relative-date zone for owners and visitors.

## Data and the server

- **Timeouts (`src/client/client.ts`):** `pad`/MCP abort after 30 s (10 min export/import); PWA has none (local cache + outbox retries).
- **Request id:** a failure of the server's (`5xx`) ends with the id that finds it in the log ([deployment.md](deployment.md#logs--builds)) in every client; `pad` and MCP show it on refusals too. `test/clients.test.ts` has each client in `CLIENTS` (`src/shared/domain/operations.ts`) show it.
- **What an error says beyond its message** (`ErrorDetails`, `src/shared/domain/errors.ts`): `pad` prints every field that is wrong and points at the place in a formula, and with `--json` answers them beside `code` (`error` is the message there); MCP answers the message, then the API's JSON of the error as a second text; Raycast's toast has every field; the PWA words the first. `test/mistakes.ts` holds what each client tells of the same mistakes, or why it can't meet one.
- **Locale:** PWA is `en` or `pt-BR` (incl. errors); `pad` is English (CLI keywords, Effect help, agent usage).
- **Links by id (`[[id|Title]]`):** PWA picker and MCP (`?links=id`) store ids; `pad` and manual typing store raw body text.

## The program itself

`pad` alone has commands that work on its own machine, with no endpoint: connecting an agent, running the MCP server and updating itself (`[[program]]` in [contracts/clients.toml](../contracts/clients.toml)).

## Apps

Connected apps live under `integrations/apps/<name>/` (own `package.json` and lockfile). Like the PWA, they act as the person (`author: human`, `pad_author=human`, `client:` normalized app name, no `caller`), expose the subset in [contracts/clients.toml](../contracts/clients.toml), and open everything else in the PWA.

- **Integration rules:** import only `src/shared/` and `src/client/oauth.ts` (`test/architecture.test.ts`; tests in `test/integrations/`). Use `discover`/`register`/`exchangeCode`/`renewHeld`/`revoke` (`src/client/oauth.ts`, [http.md](http.md#signing-apps-in-with-oauth)), `ifMatchHeader` (`src/modules/notes/domain/versions.ts`), `readError` (`src/shared/domain/errors.ts`) with `withRequestId` (`src/shared/domain/operations.ts`), and only used scopes ([tokens.md](tokens.md#pick-the-narrowest-scopes)).
- **Errors & renewal:** `401` refreshes once under an app lock via `renewHeld` (re-auth on `invalid_grant`/`invalid_client`); `403` surfaces the missing scope and keeps input; `412` reloads the note. Custom redirect schemes require exact trust in **Account & access › Connected apps › Trusted redirect URIs** or `PAD_OAUTH_REDIRECTS` (loopback always works).

### Raycast (`integrations/apps/raycast/`)

Listed as **Scratchy** (macOS/Windows; US English only — Raycast has no localization). Restoring an older version and the trash open in the PWA. Commands, widget, and preferences: `integrations/apps/raycast/manifest.ts`; `SCOPES`, `CLIENT_NAME`, and `DEFAULT_URL`: `integrations/apps/raycast/src/helpers/client.ts`; `REDIRECT_URI` and Raycast OAuth/storage: `integrations/apps/raycast/src/helpers/api.ts`.

- **Dev install:** trust `REDIRECT_URI` (`raycast://oauth?package_name=Extension`) in **Connected apps › Trusted redirect URIs**, run `bun install` at root then `cd integrations/apps/raycast && bun install && bun run dev`, set **Scratchpad URL** in preferences, and approve consent in **Search Notes** as **You**. (`ray` CLI requires Node — the repo's sole exception to Bun-only tooling.)
- **Changing it:** edit `integrations/apps/raycast/manifest.ts` (never generated keys in `package.json`); `bun run dev`/`build` sync `package.json` and `raycast-env.d.ts` (commit both). Verify with `bun run build`, `bunx tsc --noEmit`, and root `bun run lint`, which holds Raycast's own rules too (`integrations/apps/raycast/.oxlintrc.json`).
- **Publishing it:** the Store takes a folder that stands alone, with an npm lockfile. `bun run build:raycast` writes one to `dist/raycast-store/` (`scripts/raycast-store.ts`), the shared files included, and runs Raycast's checks and build on it. Before `npm run publish` there: `author` is the Raycast username of whoever publishes, `CHANGELOG.md` has an entry titled `## [What changed] - {PR_MERGE_DATE}`, and a `metadata` folder beside the manifest holds three to six 2000 × 1250 PNG screenshots, taken with Raycast's **Capture Window** in one theme and without personal notes. When Raycast merges it, it compresses the images and dates the changelog, and refuses the next publish until the copy has those changes: run `npx @raycast/api@latest pull-contributions` in the copy and bring the images and `CHANGELOG.md` back beside the manifest, since the export writes its folder anew.
