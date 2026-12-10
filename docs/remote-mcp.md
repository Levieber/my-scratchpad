# Remote MCP clients (Claude's connectors, ChatGPT, …)

A coding agent starts the MCP server as a process on your machine (`src/mcp.ts`, see [agents.md](agents.md)). A hosted client can't: Claude on the web, desktop and phone, ChatGPT, or an editor connecting to a URL, calls a **remote MCP server** over HTTPS and signs in with OAuth. `src/mcp-http.ts` is that server. It is a client of the API like the others, so it changes nothing about where the notes live or who may reach them.

```
 an MCP client ──OAuth + /mcp──▶ MCP server (src/mcp-http.ts) ──PAD_TOKEN──▶ the API ──▶ SQLite
 (Claude, ChatGPT, …)            its own domain and port,         HTTP over loopback,
                                 Streamable HTTP, its own OAuth   like pad and the PWA
```

It offers the same tools as the stdio server (search, get, create, append, update, replace, history, revision, restore revision, diff, delete, restore, trash, tags, pins, pin, unpin, views, save view, update view, duplicate view, delete view, restore view, share preview, share, unshare, shares). Each write is attributed to the `client_name` the client registered with, normalized (Claude's `Claude` writes as `claude`), so the PWA and `pad history` tell clients apart from each other and from the coding agents. The access token carries that name; a token signed before it did writes as `agent` until its next refresh, at most an hour. `PAD_AUTHOR`, when set, is every write's author instead.

## What a client needs

- **The URL**: `https://<the mcp domain>/mcp` (`PAD_MCP_URL` plus `/mcp`). Streamable HTTP; the server speaks MCP from 2024-11-05 to 2026-07-28.
- **OAuth with dynamic registration**: leave a client's OAuth client id and secret fields empty. It discovers the server from the first 401, registers itself (RFC 7591), and sends you to this server's page, which asks for your `PAD_TOKEN`. **Allow** sends you back to the client, connected.
- **Its redirect URI allowed**: the server sends a code only to the exact redirect URIs in `PAD_OAUTH_REDIRECTS` (comma-separated), plus `http://` on `localhost`, `127.0.0.1` and `[::1]` for clients on your own machine. Unset, the list is Claude's callbacks (`https://claude.ai/api/mcp/auth_callback`, `https://claude.com/api/mcp/auth_callback`). Setting it replaces them, so list Claude's too if you use both. A client whose redirect isn't listed is refused at registration, and the log line `oauth registration refused` names the URI it asked for: add it if you trust that client, and restart. Removing an entry locks out the clients approved through it, at their next approval or refresh.
- **Which tools to leave on asking**: a client that lets you allow tools always or ask each time should keep `scratchpad_delete`, `scratchpad_restore_revision`, `scratchpad_pin`, `scratchpad_unpin`, `scratchpad_delete_view`, `scratchpad_save_view`, `scratchpad_update_view`, `scratchpad_duplicate_view`, `scratchpad_share` and `scratchpad_unshare` on asking, as Claude Code's permissions do: sharing makes a note public to whoever holds its link.

Where each client takes these is in its own documentation, since its screens change with its releases:

- Claude (web, desktop, mobile): [custom connectors using remote MCP](https://support.claude.com/en/articles/11175166-getting-started-with-custom-connectors-using-remote-mcp). Its callbacks are the default list.
- ChatGPT: [adding a custom MCP server](https://developers.openai.com/api/docs/guides/developer-mode).
- Claude Code, when you'd rather connect to the remote server than run `src/mcp.ts`: [remote MCP servers](https://code.claude.com/docs/en/mcp). It receives its code on loopback, which is always allowed.

## Setting it up on Railway

On Railway it runs in the `web` service's process, beside the API (`/app/pad-services`, `src/services.ts`): its own port (`PAD_MCP_PORT`, 7778) behind its own domain, the API's `PAD_TOKEN`, and calls to the API over loopback. One process because Railway counts Bun's runtime once per container ([deployment.md](deployment.md#per-container-as-railway-counts-it)); it stays a client all the same, reaching the API only over HTTP. From a clone, alone, `bun run start:mcp`. Once the IaC is applied (see [deployment.md](deployment.md#railway)):

```sh
# its public https address: in the dashboard, web → Settings → Networking → Generate Domain,
# port 7778 (the CLI generates one Railway domain per service, which the API has)
railway variables --service web --set "PAD_MCP_URL=https://<that domain>" \
  --set "PAD_OAUTH_SECRET=$(openssl rand -hex 32)"              # its origin; signs the clients' tokens
# only for clients other than Claude: their exact redirect URIs, Claude's kept if you use it
railway variables --service web --set "PAD_OAUTH_REDIRECTS=https://claude.ai/api/mcp/auth_callback,https://claude.com/api/mcp/auth_callback,<another client's>"
```

Then give `https://<the mcp domain>/mcp` to the client, as its documentation above says.

## How it signs in

The MCP authorization spec asks a remote server to be an OAuth 2.1 resource, discoverable from a 401. `src/mcp/oauth/` implements the parts hosted clients use, and nothing else:

| Endpoint                                      | What it is                                                                                                                   |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `POST /mcp` without a token                   | `401` with `WWW-Authenticate: Bearer resource_metadata="…/.well-known/oauth-protected-resource/mcp"`, which starts discovery |
| `GET /.well-known/oauth-protected-resource`   | RFC 9728: the resource (`<origin>/mcp`) and its authorization server (this origin); also under `…/mcp`                       |
| `GET /.well-known/oauth-authorization-server` | RFC 8414: the endpoints below, PKCE `S256` only, `iss` in the response                                                       |
| `POST /register`                              | RFC 7591 dynamic registration                                                                                                |
| `GET /authorize`, `POST /authorize`           | the approval page and its answer; a code goes back with `state` and `iss` (RFC 9207)                                         |
| `POST /token`                                 | `authorization_code` (with the PKCE verifier) and `refresh_token`                                                            |
| `GET /health`                                 | open: the process is up (it doesn't call the API)                                                                            |

The decisions:

- **You approve with `PAD_TOKEN`.** There are no accounts (one deployment is one scratchpad), so the owner proves it is them with the secret the PWA and `pad login` already ask for. The page compares it in constant time, logs a refused attempt (never what was typed), and is served with a CSP that lets nothing load and the form post only to itself and the client, `frame-ancestors 'none'` and `no-store`.
- **Codes go only where the owner said.** Registration, the approval page and the token endpoint all check a redirect against `PAD_OAUTH_REDIRECTS` (exact matches, no patterns: a pattern would let a code reach a path nobody checked) and loopback. A phished approval can't send a code anywhere else. Each entry is an absolute URI without a fragment, `https:` or an app's own scheme (`cursor://…`); `http:` beyond loopback, `javascript:`, `data:` and the like stop the server at startup, naming the entry, rather than falling back to the default. The browser `Origin` check (against DNS rebinding) allows the origins of the listed `https:` entries, so a client allowed to receive codes also passes it.
- **Signed, not stored.** The service has no database (it is a client), and a redeploy must not sign every client out. A client id carries what the client registered, and access and refresh tokens carry the grant, all signed with HMAC-SHA-256 under a key derived from `PAD_OAUTH_SECRET` (or `PAD_TOKEN` when it is unset). A client's secret is derived from its id. Authorization codes are the exception: they live five minutes and are spent once, so they are kept in memory, which is why the service runs one replica.
- **Bound to this resource.** An access token names `<origin>/mcp` as its audience (RFC 8707) and lasts an hour; the refresh token lasts 30 days and is replaced on every refresh, so a client in use stays signed in. A request naming another resource is refused (`invalid_target`). `PAD_TOKEN` itself is never accepted on `/mcp`.
- **OAuth's error shape.** These endpoints answer `{ error, error_description }` with OAuth's codes, since OAuth clients read those; `/mcp`'s own 401 and 404s use the API's `{ error, message }`.

**Signing every client out:** set a new `PAD_OAUTH_SECRET`. Changing `PAD_TOKEN` does it too when `PAD_OAUTH_SECRET` is unset, and it also signs out the PWA and every `pad login`. There is no per-client revocation (removing its redirect from `PAD_OAUTH_REDIRECTS` is the nearest): tokens aren't stored, so there is nothing to delete one from.

## Running it locally

```sh
PAD_TOKEN=dev bun run dev                        # the API on :7777
PAD_TOKEN=dev bun src/mcp-http.ts                # http://127.0.0.1:7778/mcp
```

It takes the API's address and token from `pad login`, like the stdio server (`PAD_URL`, `PAD_TOKEN` override them), and refuses to start without a token. Hosted clients only connect to https, so a local server is for the MCP Inspector (`bunx @modelcontextprotocol/inspector`, transport "Streamable HTTP", URL above) or `claude mcp add --transport http scratchpad http://127.0.0.1:7778/mcp`.

Claude Code also loads the connectors of the claude.ai account it is signed in with. With both, the scratchpad's tools appear twice (the stdio server's and the connector's); turn one off in `/mcp`.

## The skill and the instructions

The server sends its instructions (what the scratchpad is for, whose name writes carry) on every connection, as the stdio server does. In Claude, the `scratchpad` skill (`integrations/agents/skill/`) can be uploaded in **Settings → Capabilities → Skills** as a zip of that folder, but it talks about `pad` too, which a remote client doesn't have.

## Logs

The service logs a line per request (method, path, status, duration; never a query string or a header), and `oauth client registered`, `oauth registration refused` (with the redirect URI it asked for), `oauth approval granted`, `oauth approval denied` and `oauth approval refused: wrong token`, each with the client's name. On Railway: `railway logs --service web` (it shares the API's process).

## Limits

- One owner: anyone who knows `PAD_TOKEN` can approve a client, as they could already use the API.
- Dynamic registration only: client ID metadata documents (an `https` client id) aren't supported. Claude's advanced OAuth fields aren't needed; a client registered by hand with `POST /register` would work in them.
- A refresh token that was replaced keeps working until it expires: without storage, reuse can't be detected.
- An access token already issued keeps working for the rest of its hour after its client's redirect is removed; the lockout starts at the next approval or refresh.
- No CORS: hosted clients call from their servers. A client running in a browser would need it.
