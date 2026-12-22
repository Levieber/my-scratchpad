# Apps

A connected app reaches a person's scratchpad from another program (launcher, widget, editor). It is not an agent (no `bun run setup`; writes are `human`). Each lives under `integrations/apps/<name>/` with its own `package.json` and lockfile.

## Connecting an app

- **Server URL:** prompt the user (default `http://127.0.0.1:7777`), strip trailing slashes.
- **OAuth 2.1 + PKCE `S256`:** use `discover`, `register` (public client, `token_endpoint_auth_method: "none"`), `exchangeCode`, `renewHeld`, and `revoke` in `src/client/oauth.ts`. Protocol rules: [http.md](http.md#signing-apps-in-with-oauth). Re-registering is cheap, so don't cache forgotten client ids.
- **Redirect:** loopback `http://127.0.0.1:<port>/…` works directly; custom schemes require exact trust in **Account & access › Connected apps › Trusted redirect URIs** or `PAD_OAUTH_REDIRECTS`.
- **Scopes & author:** request only used scopes ([tokens.md](tokens.md#pick-the-narrowest-scopes)). Pass `pad_author=human` to pre-select **You** (`author: human`, `client:` normalized app name, no `caller`; [agents.md](agents.md#who-a-notes-author-is)).
- **Writes & errors:** send `ifMatchHeader` (`src/shared/versions.ts`) on writes; parse refusals with `readError` (`src/shared/errors.ts`). Handle `401` (refresh once via `renewHeld` under an app lock; on `invalid_grant`/`invalid_client`, sign in again), `403` (show missing scope, keep input), `412` (reload note).
- **Boundaries:** import only `src/shared/` and `src/client/oauth.ts` (enforced by `test/architecture.test.ts`); integration tests live in `test/integrations/`.

## Raycast

macOS/Windows extension listed as **Scratchy** (`integrations/apps/raycast/`). Feature parity summary: [clients.md](clients.md#apps).

| Command            | Purpose                                                                                                             |
| ------------------ | ------------------------------------------------------------------------------------------------------------------- |
| **Search Notes**   | Search as you type with preview; open in browser, edit, rename (+ `[[links]]`), pin, copy link, delete+undo, logout |
| **Create Note**    | Title, Markdown body, tags                                                                                          |
| **Saved Searches** | Opens saved views                                                                                                   |
| **Quick Add**      | One-line note from Raycast search bar                                                                               |
| **Scratchy**       | Widget: latest, pinned, or tagged notes (prompts sign-in via Search Notes when logged out)                          |

- **Scopes:** `notes:read:self`, `notes:write:self`, `notes:delete:self`, `trash:restore:self`, `views:read:self`, `shares:write:self`.
- **Auth:** Raycast OAuth overlay → `raycast://oauth?package_name=Extension`, encrypted Raycast storage shared with widget.

### Install (development mode)

1. Trust `raycast://oauth?package_name=Extension` under **Account & access › Connected apps › Trusted redirect URIs**.
2. Install & run:
   ```sh
   bun install
   cd integrations/apps/raycast && bun install && bun run dev
   ```
3. Set **Scratchpad URL** in extension preferences (defaults to local server).
4. Run **Search Notes** and approve consent as **You**.

_(Raycast's `ray` CLI requires Node — the repo's sole exception to Bun-only tooling.)_

### Developing

- Declare commands/widget/preferences in `manifest.ts` (never hand-edit generated entries in `package.json`); `bun run dev`/`build` sync `package.json` and `raycast-env.d.ts` — commit both (CI and tests fail on drift). Keep dependencies hand-kept.
- Check: `bun run build`, `bunx tsc --noEmit`, root `bun run lint`.
- US English only (Raycast has no localization).
