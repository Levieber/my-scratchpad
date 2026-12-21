# Apps

An app is a program a person uses to reach their scratchpad from somewhere else: a launcher, a widget, an editor. It is not an agent: it has no entry in `bun run setup`, since the person signs in from the app itself, and what they write through it is theirs (`human`). Each app is a folder in `integrations/apps/` with its own `package.json` and lockfile; Raycast's is [`integrations/apps/raycast/`](../integrations/apps/raycast/), and another app is another folder beside it.

## What an app needs to connect

- **The server's address.** Ask the person for it, defaulting to the local server (`http://127.0.0.1:7777`), and drop trailing slashes before joining a path to it.
- **OAuth 2.1 sign-in, with PKCE `S256`.** Read the endpoints from `/.well-known/oauth-authorization-server` (`discover`), register as a public client (`register`, `token_endpoint_auth_method: "none"`) under the app's own name, send the person to the authorization endpoint, and trade the code for tokens (`exchangeCode`), all in `src/client/oauth.ts`. Registering costs nothing, so an app may register on every sign-in and never hold a client the server has forgotten.
- **A redirect the person trusts.** Loopback addresses (`http://127.0.0.1:<port>/…`) always work. Any other address, such as an app's own scheme, must be trusted exactly: by the person, under **Account & access › Connected apps › Trusted redirect URIs**, or by the server's owner, in `PAD_OAUTH_REDIRECTS` ([remote-mcp.md](remote-mcp.md)). Until then the consent screen refuses, naming where to trust it.
- **The access it needs, and no more.** Ask for the scopes the app's features use ([tokens.md](tokens.md#pick-the-narrowest-scopes)); the person reads each one on the consent screen, and the grant is capped to their role.
- **The person as the author.** Pass `pad_author=human` on the authorization request, so the consent screen starts from **You**. The app's writes are then recorded as `author: human`, with the app's registered name, normalized, as their `client` (`Raycast` → `raycast`) and no `caller` ([agents.md](agents.md#who-a-notes-author-is)). The sign-in binds this: no request header changes it.
- **If-Match on every write.** Send the `updated_at` the app read, as `ifMatchHeader` (`src/shared/versions.ts`) writes it, so a change made meanwhile elsewhere is refused (`412 noteChanged`) instead of overwritten.
- **The API's errors.** Every refusal is `{ error, message }` with a code from `src/shared/errors.ts`; read it with `readError`.
  - `401 unauthorized`: renew the sign-in once and try the request once more. If renewing fails with `invalid_grant` or `invalid_client`, the sign-in has ended: forget it and ask the person to sign in again.
  - `403 forbidden`: the sign-in lacks the scope the message names. Show the message, keep what the person typed, and let them decide to sign in again for more.
  - `412 noteChanged`: reload the note and let the person try again.
- **One renewal at a time.** A refresh token works once, and spending one twice ends the whole sign-in. Every process that shares a sign-in (a command and a widget, say) renews it through `renewHeld` (`src/client/oauth.ts`), under a lock of the app's own, and takes the tokens another process left if it got there first.
- **Signing out ends the grant.** `revoke` it at the server, so it leaves **Connected apps**; the person can also disconnect the app there.

An app takes types (`src/shared/domain.ts`), error codes, versions and sign-in from `src/shared/` and `src/client/oauth.ts`, and nothing else from `src/`: it runs inside another program, where `pad`'s configuration files and environment don't exist. `test/architecture.test.ts` holds it to that. Tests in `test/integrations/` drive its requests against a real server.

## Raycast

Search, write and edit notes from Raycast, on macOS and Windows. It is listed in Raycast as **Scratchy**, its widget too.

| Command               | What it does                                                                                                                                                                                                           |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Search Notes**      | Search as you type, in the server's query syntax, with a preview. Open a note in the browser, edit or rename it (offering to update `[[links]]`), pin it, copy it or its share link, delete it with undo, or sign out. |
| **Create Note**       | A note with a title, a Markdown body and tags.                                                                                                                                                                         |
| **Saved Searches**    | The saved views, each opening its search.                                                                                                                                                                              |
| **Quick Add**         | A note from one line typed in Raycast's search bar.                                                                                                                                                                    |
| **Scratchy** (widget) | The latest, pinned or tagged notes, each with a preview.                                                                                                                                                               |

It asks for `notes:read:self`, `notes:write:self`, `notes:delete:self`, `trash:restore:self` (a delete's undo), `views:read:self` and `shares:write:self`. It signs in through Raycast's OAuth overlay, which sends the person back to `raycast://oauth?package_name=Extension`; the tokens stay in Raycast's encrypted storage, shared by the commands and the widget. The widget can't show the consent screen, so signed out it offers to sign in from Search Notes.

### Installing

It isn't in the Raycast Store: it runs from this repository, in Raycast's development mode.

1. In the scratchpad, open **Account & access › Connected apps** and add `raycast://oauth?package_name=Extension` under **Trusted redirect URIs**.
2. Install and start it:

   ```sh
   bun install                               # the repository's packages, which the extension imports
   cd integrations/apps/raycast
   bun install
   bun run dev                               # ray develop: adds it to Raycast while it runs
   ```

   Raycast keeps the extension after `bun run dev` stops.

3. In Raycast, open the extension's preferences and set **Scratchpad URL** to the server's address (the default is the local server).
4. Run **Search Notes**. Raycast opens the consent screen in the browser: approve it, with **You** as the author.

`ray` (Raycast's CLI, run by `bun run dev` and `bun run build`) runs on Node, the one exception to this repository's Bun-only rule: Raycast runs extensions on its own Node runtime, and builds them with it.

### Changing it

- Commands, the widget and preferences are declared in `manifest.ts`, not by hand in `package.json`: `bun run dev` and `bun run build` write them there, and `ray` then writes their types to `raycast-env.d.ts`. Commit both: a test fails while `package.json` differs from the manifest, and CI fails when a build changes either. The dependencies in `package.json` stay hand-kept.
- `bun run build` builds it to `dist/` as Raycast would; `bunx tsc --noEmit` type-checks it. `bun run lint` at the root lints and formats it with the rest of the repository, once its packages are installed.
- All its text is US English, with no localization: Raycast has none, and its store guidance asks extensions not to add their own.
