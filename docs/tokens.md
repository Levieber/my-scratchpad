# Credentials for clients and apps

For anyone who writes a client of the API (a script, a Raycast extension, another agent) or changes one of ours. How each credential is made is in [http.md](http.md#scopes) and [remote-mcp.md](remote-mcp.md); how local coding agents get theirs is in [agents.md](agents.md#each-agents-own-sign-in).

## Pick the narrowest scopes

A scope is `<resource>:<action>:<modifier>` (`notes:read:self`). Ask for what the client does, not what it might: a note viewer needs `notes:read:self`; one that also saves needs `notes:write:self`. Deleting, publishing a share link, purging the trash, reverting activity, exporting, importing and backups are separate scopes (`notes:delete:self`, `shares:write:self`, `trash:purge:self`, `activity:revert:self`, `export:read:self`, `import:write:self`, `backups:read:self`, `backups:write:all`): ask for one only when a person can see why, because they read the list on the consent screen. Scopes match exactly (`:all` never grants `:self`), and `sessions:manage:self`, `grants:manage:self` and `oauth:approve:self` can't be granted to an app. The route-to-scope table is in [http.md](http.md#scopes); `scopes_supported` in `/.well-known/oauth-authorization-server` lists what an app may ask for. A coding agent gets `AGENT_SCOPES` (`src/shared/oauth.ts`).

Sign an app in with OAuth 2.1 (public client, PKCE `S256`, loopback or registered redirect) when a browser is available: it can be narrow, it is listed in **Account & access › Connected apps**, it refreshes, and it is revoked alone. For headless scripts and webhooks, create a scoped personal access token (`padpat_…`, `pad token create` or **Account & access › Access tokens**). Every grant and personal access token belongs to the user who created it and is capped to that user's current role (`scopes ∩ role.scopes`) — so a member can never mint admin scopes, and demoting a role narrows existing credentials immediately.

### Example: a read-only launcher extension

A Raycast-style extension that only searches notes registers as a public client (`POST /oauth/register`, `token_endpoint_auth_method: "none"`, its loopback or custom-scheme redirect) and sends the person to:

```
GET /oauth/authorize?response_type=code&client_id=…&redirect_uri=…&code_challenge=…&code_challenge_method=S256&state=…&scope=notes:read:self
```

The consent screen then lists one permission. Searching works; if the extension later tries `POST /api/notes`, the API answers `403 forbidden` naming `notes:write:self`, and the extension shows "needs permission to edit notes" and offers a new sign-in that asks for it, rather than failing silently. A `401` on the search means the grant ended: it refreshes once, and on `invalid_grant` it asks the person to sign in again.

## `401` and `403`

- **`401 unauthorized`**: no valid credential. Refresh an OAuth access token once from its refresh token and retry the request once; if that fails, the grant is gone (`invalid_grant`): ask the person to sign in again. Don't retry in a loop.
- **`403 forbidden`**: the credential is fine but lacks the route's scope, named in the message. Refreshing doesn't help. Show it, and let the person decide to widen the grant; never fall back to a broader credential yourself.

A refresh token works once: two processes sharing a file must refresh one at a time (`renewSignIn`, `src/client/oauth-file.ts`).

## Where a credential may live

- In a file only the person can read (mode `0600`), written whole and moved into place, which a config **names** (`--agent <name>`, `PAD_AGENT`, `--token-file <path>`, `PAD_TOKEN_FILE`).
- In the OS's secret store, where an app has one.

And never in: browser page storage (`localStorage`, `sessionStorage`, IndexedDB; the PWA uses an `HttpOnly` cookie so no script reads it), a URL or query string, a note, an agent's config file (`~/.claude.json`, `~/.codex/config.toml`, `opencode.json`, `mcp_config.json`, which people sync and inspect), a command-line argument (it shows in `ps`), a shell history, a commit, or a log. A client that logs requests redacts `Authorization`.

## Revoking

A grant that leaked: **Account & access › Connected apps › Disconnect** (`DELETE /api/oauth/grants/{id}`), or `pad logout` / `pad agent remove <name>` on the machine that holds it. A personal access token that leaked: **Account & access › Access tokens › Revoke** (`DELETE /api/tokens/{id}` or `pad token revoke <id>`). Revoking ends access at once.
