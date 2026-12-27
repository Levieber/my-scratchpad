# Remote MCP clients

Hosted clients (Claude web/desktop/mobile, ChatGPT, HTTP editors) connect to `src/mcp/http.ts` over Streamable HTTP instead of spawning `pad mcp` ([agents.md](agents.md)). It runs in the API process (`src/services.ts`), holds no secrets, and forwards each connector's OAuth bearer token to the API ([http.md](http.md#signing-apps-in-with-oauth)). Tool list: `mcp` in [contracts/clients.toml](../contracts/clients.toml).

```
MCP client ──OAuth──▶ API (consent, OAuth server) ──▶ SQLite
    └──/mcp + token──▶ src/mcp/http.ts ──same token──▶ API
```

## Client setup

Connecting one, for a person: `src/modules/docs/server/manual/en/connect-an-agent.md`.

- **Endpoint:** `https://<domain>/mcp` (same origin as API; MCP protocol `2024-11-05` to `2026-07-28`).
- **OAuth:** dynamic registration (RFC 7591), discovered from the initial `401`.
- **Redirects:** exact match against loopback `http://`, `PAD_OAUTH_REDIRECTS` (defaults to `https://claude.ai/api/mcp/auth_callback`, `https://claude.com/api/mcp/auth_callback` when unset; overriding replaces them), or account-trusted `user_oauth_redirects` ([http.md](http.md#signing-apps-in-with-oauth)). An app with any valid address may register; the consent screen refuses one that isn't trusted, naming it and where to trust it. An address that can't be valid is refused at registration and logged as `oauth registration refused`.
- **Keep on prompt:** every tool that isn't marked read-only, except those that save a note (`integrations/agents/setup/allowed.ts`).
- **Client docs:** [Claude](https://support.claude.com/en/articles/11175166-getting-started-with-custom-connectors-using-remote-mcp), [ChatGPT](https://developers.openai.com/api/docs/guides/developer-mode), [Claude Code HTTP MCP](https://code.claude.com/docs/en/mcp).

## Railway & local run

In production, `web` runs `/app/pad-services` (`src/services.ts`, `bun run start:services`) on one origin (`PAD_PUBLIC_URL` or Railway domain). Extra clients beyond Claude:

```sh
railway variables --service web --set "PAD_OAUTH_REDIRECTS=https://claude.ai/api/mcp/auth_callback,https://claude.com/api/mcp/auth_callback,<other>"
```

Local testing (Inspector or Claude Code; hosted clients need https):

```sh
bun src/services.ts   # API + /mcp on http://127.0.0.1:7777
bunx @modelcontextprotocol/inspector   # transport "Streamable HTTP", URL http://127.0.0.1:7777/mcp
claude mcp add --transport http scratchpad http://127.0.0.1:7777/mcp
```

_(If Claude Code also loads claude.ai connectors, tools appear twice — disable one in `/mcp`.)_

## OAuth resource metadata (`src/mcp/resource.ts`)

| Endpoint                                    | Behavior                                                                                                     |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `POST /mcp` (no live token)                 | `401` + `WWW-Authenticate: Bearer resource_metadata="…/.well-known/oauth-protected-resource/mcp", scope="…"` |
| `GET /.well-known/oauth-protected-resource` | RFC 9728 metadata (resource, auth server, scopes); also under `…/mcp`                                        |
| `GET /health`                               | Open liveness check                                                                                          |

- Validates OAuth access tokens via `GET /api/oauth/grant` (PATs refused on `/mcp`; API unreachable → `503`, not `401`).
- Requests notes (read/write/delete), trash (read/restore), views, and shares — never import, export, backups, or activity.
- Access token 1 h, refresh 30 d (rotating, reuse revokes grant). `Origin` check allows `https:` origins from `PAD_OAUTH_REDIRECTS`. RFC 8707 `resource` is used only for attribution (`client: mcp`, `caller` = host).

## Logs & limits

- Logs each request as the API does ([deployment.md](deployment.md#logs--builds)); the API logs OAuth register/refuse/grant/deny (`railway logs --service web`).
- Grants are per-user and capped by role (`scopes ∩ role.scopes`).
- Dynamic registration only (no HTTPS client ID metadata documents); no CORS.
- Removing a redirect leaves active 1 h access tokens valid until revoked in **Connected apps**.
- `integrations/agents/skill/` can be uploaded to Claude manually, though it references local `pad`.
