# Credentials for clients and apps

Guide for writing or changing API clients (scripts, connected apps, agents). Making a token and using it in a script, for a person: `src/modules/docs/server/manual/en/access-tokens.md`. Routes & scopes: [http.md](http.md#scopes). Remote MCP: [remote-mcp.md](remote-mcp.md). Local agents: [agents.md](agents.md#each-agents-own-sign-in).

## Pick the narrowest scopes

Request only what the client uses (`<resource>:<action>:<modifier>`, exact match, capped to owner's current role `scopes ∩ role.scopes`). Dangerous actions are separate scopes (`notes:delete:self`, `shares:write:self`, `trash:purge:self`, `activity:revert:self`, `export:read:self`, `import:write:self`, `backups:read:self`, `backups:write:all`). `sessions:manage:self`, `grants:manage:self`, and `oauth:approve:self` are never grantable to apps. See `scopes_supported` in `/.well-known/oauth-authorization-server` and `AGENT_SCOPES` (`src/modules/access/domain/oauth.ts`).

- **Interactive clients (browser available):** OAuth 2.1 public client + PKCE `S256` ([http.md](http.md#signing-apps-in-with-oauth)) — narrow, visible in **Connected apps**, rotatable, revocable alone.
- **Headless scripts/webhooks:** personal access token (`padpat_…`, from **Account & access › Access tokens**; `pad token create` needs a token that holds `tokens:manage:self`, which no OAuth sign-in may have, `pad`'s included).

A site or app that only needs some of the notes takes a limit to one tag as well ([http.md](http.md#limited-to-a-tag)): `pad token create --name blog --scope notes:read:self --scope files:read:self --tag status:published`.

Example (read-only launcher): register publicly (`POST /oauth/register`, `token_endpoint_auth_method: "none"`) and authorize:

```
GET /oauth/authorize?response_type=code&client_id=…&redirect_uri=…&code_challenge=…&code_challenge_method=S256&state=…&scope=notes:read:self
```

If it later calls `POST /api/notes`, `403 forbidden` names `notes:write:self` — surface that and let the user re-authorize.

## `401` and `403`

- **`401 unauthorized`:** refresh an OAuth token once and retry once; on `invalid_grant`, prompt sign-in (never loop). Refresh tokens are single-use — serialize across shared processes (`renewSignIn`, `src/client/oauth-file.ts`, or `renewHeld`, `src/client/oauth.ts`).
- **`403 forbidden`:** valid credential lacking the named scope. Refreshing will not help; show the message and let the user widen the grant (never fall back to a broader credential).

## Storage & revocation

- **Store only in:** `0600` files written atomically (referenced by `--agent`, `PAD_AGENT`, `--token-file`, `PAD_TOKEN_FILE`) or OS secret storage.
- **Never in:** `localStorage`/`sessionStorage`/`IndexedDB` (PWA uses an `HttpOnly` cookie), URLs/query strings, notes, agent config files (`~/.claude.json`, `~/.codex/config.toml`, `opencode.json`, `mcp_config.json`), CLI args, shell history, commits, or logs (redact `Authorization`).
- **Revoke immediately:** **Connected apps › Disconnect** (`DELETE /api/oauth/grants/{id}`), `pad logout`, `pad agent remove <name>`, or **Access tokens › Revoke** (`DELETE /api/tokens/{id}` / `pad token revoke <id>`).
