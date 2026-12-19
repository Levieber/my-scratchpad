# Remote MCP clients (Claude's connectors, ChatGPT, …)

A coding agent starts the MCP server as a process on your machine (`src/mcp.ts`, see [agents.md](agents.md)). A hosted client can't: Claude on the web, desktop and phone, ChatGPT, or an editor connecting to a URL, calls a **remote MCP server** over HTTPS and signs in with OAuth. `src/mcp-http.ts` is that server. It is a client of the API like the others, and holds no secret: the API is the authorization server (see [http.md](http.md#signing-apps-in-with-oauth)), and the MCP server passes each connector's own token on to it.

```
 an MCP client ──sign in──▶ the API (consent screen, OAuth server) ──▶ SQLite
 (Claude, ChatGPT, …)  │
                       └──/mcp + its token──▶ MCP server (src/mcp-http.ts) ──the same token──▶ the API
                                              own domain and port, Streamable HTTP
```

It offers the same tools as the stdio server (search, get, create, append, update, replace, history, revision, restore revision, diff, delete, restore, trash, tags, pins, pin, unpin, views, save view, update view, duplicate view, delete view, restore view, share preview, share, unshare, shares). Each call reaches the API as the connector, so its writes carry the `client_name` it registered with, normalized (Claude's `Claude` writes as `claude`), or `human` when you chose that on the consent screen, and it can do only what you approved there. `PAD_AUTHOR` doesn't apply to it.

## What a client needs

- **The URL**: `https://<the mcp domain>/mcp` (`PAD_MCP_URL` plus `/mcp`). Streamable HTTP; the server speaks MCP from 2024-11-05 to 2026-07-28.
- **OAuth with dynamic registration**: leave a client's OAuth client id and secret fields empty. It discovers the server from the first 401, registers itself (RFC 7591), and sends you to the API's consent screen in your browser (signing you in first if you aren't). **Allow** sends you back to the client, connected. The connector appears in Settings › Connected apps, where you can disconnect it.
- **Its redirect URI allowed**: the API sends a code only to the exact redirect URIs in `PAD_OAUTH_REDIRECTS` (comma-separated), plus `http://` on `localhost`, `127.0.0.1` and `[::1]` for clients on your own machine. Unset, the list is Claude's callbacks (`https://claude.ai/api/mcp/auth_callback`, `https://claude.com/api/mcp/auth_callback`). Setting it replaces them, so list Claude's too if you use both. A client whose redirect isn't listed is refused at registration, and the API's log line `oauth registration refused` names the URI it asked for: add it if you trust that client, and restart. Removing an entry locks out the clients approved through it, at their next approval or refresh. The variable is read by the API's process; the MCP server reads it only for the origins its browser check allows.
- **Which tools to leave on asking**: a client that lets you allow tools always or ask each time should keep `scratchpad_delete`, `scratchpad_restore_revision`, `scratchpad_pin`, `scratchpad_unpin`, `scratchpad_delete_view`, `scratchpad_save_view`, `scratchpad_update_view`, `scratchpad_duplicate_view`, `scratchpad_share` and `scratchpad_unshare` on asking, as Claude Code's permissions do: sharing makes a note public to whoever holds its link.

Where each client takes these is in its own documentation, since its screens change with its releases:

- Claude (web, desktop, mobile): [custom connectors using remote MCP](https://support.claude.com/en/articles/11175166-getting-started-with-custom-connectors-using-remote-mcp). Its callbacks are the default list.
- ChatGPT: [adding a custom MCP server](https://developers.openai.com/api/docs/guides/developer-mode).
- Claude Code, when you'd rather connect to the remote server than run `src/mcp.ts`: [remote MCP servers](https://code.claude.com/docs/en/mcp). It receives its code on loopback, which is always allowed.

## Setting it up on Railway

On Railway it runs in the `web` service's process, beside the API (`/app/pad-services`, `src/services.ts`): its own port (`PAD_MCP_PORT`, 7778) behind its own domain, with no token, and calls to the API over loopback. Connectors sign in at the API's public address (`PAD_PUBLIC_URL`, or Railway's domain for the service), which `src/services.ts` hands to it. One process because Railway counts Bun's runtime once per container ([deployment.md](deployment.md#per-container-as-railway-counts-it)); it stays a client all the same, reaching the API only over HTTP. From a clone, alone, `bun run start:mcp`. Once the IaC is applied (see [deployment.md](deployment.md#railway)):

```sh
# its public https address: in the dashboard, web → Settings → Networking → Generate Domain,
# port 7778 (the CLI generates one Railway domain per service, which the API has)
railway variables --service web --set "PAD_MCP_URL=https://<that domain>"   # its origin
# only for clients other than Claude: their exact redirect URIs, Claude's kept if you use it
railway variables --service web --set "PAD_OAUTH_REDIRECTS=https://claude.ai/api/mcp/auth_callback,https://claude.com/api/mcp/auth_callback,<another client's>"
```

Then give `https://<the mcp domain>/mcp` to the client, as its documentation above says.

## How it signs in

The MCP authorization spec asks a remote server to be an OAuth 2.1 resource, discoverable from a 401. This server is only that resource; `src/mcp/resource.ts` implements it:

| Endpoint                                    | What it is                                                                                                                                                                     |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `POST /mcp` without a live token            | `401` with `WWW-Authenticate: Bearer resource_metadata="…/.well-known/oauth-protected-resource/mcp", scope="…"`, which starts discovery and asks for the scopes the tools need |
| `GET /.well-known/oauth-protected-resource` | RFC 9728: the resource (`<origin>/mcp`), the API as its authorization server, and the scopes; also under `…/mcp`                                                               |
| `GET /health`                               | open: the process is up (it doesn't call the API)                                                                                                                              |

Registration, the consent screen, tokens and revoking are the API's ([http.md](http.md#signing-apps-in-with-oauth)). The decisions:

- **The token is the API's.** The MCP server holds no store and no secret. It asks the API (`GET /api/oauth/grant`) whether a bearer is a live access token, then makes each tool call to the API with that same token, so the API enforces the scopes and names the author. `PAD_TOKEN` is never accepted on `/mcp`. When the API can't be reached the answer is `503`, not `401`, so a connector isn't sent through sign-in again for an outage.
- **Scopes.** The challenge asks for notes (read, write, delete), the trash (read, restore), saved searches and share links. Import, export, backups and activity aren't asked for, so a connector can't do them even if its person would allow it.
- **You approve on the API.** You are signed in there with your session, so the secret is never typed into a page of a connector. Codes go only to the exact redirect URIs in `PAD_OAUTH_REDIRECTS` (no patterns) and loopback; the browser `Origin` check (against DNS rebinding) on `/mcp` allows the origins of the listed `https:` entries.
- **Lifetimes.** An access token lasts an hour; the refresh token lasts 30 days and is replaced on every refresh. A refresh token used twice ends its grant. Audience (RFC 8707 `resource`) isn't enforced: the API ignores it.

**Disconnecting one connector:** Settings › Connected apps (or `DELETE /api/oauth/grants/{id}`): its tokens stop working at once. **Signing every client out:** set a new `PAD_TOKEN` (also signs out the PWA and every `pad login`).

## Running it locally

```sh
PAD_TOKEN=dev bun run dev                        # the API on :7777
PAD_TOKEN=dev bun src/mcp-http.ts                # http://127.0.0.1:7778/mcp
```

It takes the API's address from `pad login`, like the stdio server (`PAD_URL` overrides it), and needs no token; sign-in happens at that address, or at `PAD_PUBLIC_URL` when the API is reached by another name. Hosted clients only connect to https, so a local server is for the MCP Inspector (`bunx @modelcontextprotocol/inspector`, transport "Streamable HTTP", URL above) or `claude mcp add --transport http scratchpad http://127.0.0.1:7778/mcp`.

Claude Code also loads the connectors of the claude.ai account it is signed in with. With both, the scratchpad's tools appear twice (the stdio server's and the connector's); turn one off in `/mcp`.

## The skill and the instructions

The server sends its instructions (what the scratchpad is for, whose name writes carry; their mention of `PAD_AUTHOR` is for the stdio server) on every connection, as the stdio server does. In Claude, the `scratchpad` skill (`integrations/agents/skill/`) can be uploaded in **Settings → Capabilities → Skills** as a zip of that folder, but it talks about `pad` too, which a remote client doesn't have.

## Logs

The service logs a line per request (method, path, status, duration; never a query string or a header). Registrations and approvals are logged by the API (`oauth client registered`, `oauth registration refused` with the redirect URI it asked for, `oauth approval granted`, `oauth approval denied`), each with the client's name. On Railway: `railway logs --service web` (it shares the API's process).

## Limits

- One owner: anyone who can sign in to the PWA can approve a client, as they could already use the API.
- Dynamic registration only: client ID metadata documents (an `https` client id) aren't supported.
- An access token already issued keeps working for the rest of its hour after its client's redirect is removed; disconnect it in Settings to end it at once.
- No CORS: hosted clients call from their servers. A client running in a browser would need it.
