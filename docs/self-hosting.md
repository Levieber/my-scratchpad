# Self-hosting

Scratchpad is one process and one SQLite file. Running it yourself means you own the notes: nothing leaves your machine unless you point a client at somewhere else.

Each instance supports multiple accounts with rankable roles (`admin`, `member`), single-use expiring invites, OAuth 2.1 for apps/agents, and scoped personal access tokens (`padpat_…`). Authentication is always enabled: on first boot with no accounts yet, the server generates and logs a one-time setup token (or honors `PAD_SETUP_TOKEN`) used to claim the initial `admin` account.

## Choose where it runs

| Where                      | Good for                            | What you do                                                             |
| -------------------------- | ----------------------------------- | ----------------------------------------------------------------------- |
| Your machine (loopback)    | one person, one computer            | `bun run start` (listens on `127.0.0.1:7777`)                           |
| A server you control (VPS) | reaching it from phone and laptop   | Docker or a clone behind HTTPS; see below                               |
| Railway + Cloudflare       | the same, without managing a server | the repo's Alchemy IaC in `.infra/`; see [deployment.md](deployment.md) |

## On your machine

```sh
git clone <your fork or this repo> && cd my-scratchpad
bun install
bun run start        # http://127.0.0.1:7777; the database is ~/.local/share/scratchpad/pad.db
```

Copy the one-time setup token printed at startup and open `http://127.0.0.1:7777` to create the initial `admin` account.

## With Docker

The `Dockerfile` builds an image holding two executables: the server alone (`/app/pad-server`, the default), and the server with the MCP server over HTTP in the same process (`/app/pad-services`). It listens on every interface and keeps the database on `/data`:

```sh
docker build -t scratchpad .
docker run -d -p 7777:7777 -v scratchpad:/data scratchpad
```

Put HTTPS in front of it as below. For remote MCP clients too (Claude's connectors, ChatGPT…), run `/app/pad-services` instead, which serves `/mcp` on the same origin as the API:

```sh
docker run -d -p 7777:7777 -v scratchpad:/data scratchpad /app/pad-services
```

## On a server

1. Install [Bun](https://bun.sh), clone the repo and run `bun install`.
2. Start it, binding a non-loopback address (optionally setting `PAD_SETUP_TOKEN` before first boot):

   ```sh
   PAD_HOST=0.0.0.0 PAD_DB=/var/lib/scratchpad/pad.db bun run start
   ```

3. Put a reverse proxy with HTTPS (Cloudflare, Caddy, nginx) in front. Credentials travel in headers and cookies, so never expose the plain HTTP port. The session cookie is `Secure` off loopback, so HTTPS is required to sign in remotely. Set `PAD_PUBLIC_URL` to the public origin (and `PAD_TRUST_CF_PROXY=1` only when behind Cloudflare).
4. Keep it running with your service manager. A systemd unit is enough: `ExecStart=/bin/sh <the clone>/scripts/start.sh server`, `WorkingDirectory=<the clone>`, a `PATH` that finds `bun`, and the variables above in `Environment=` or an `EnvironmentFile=`. The script builds the server into one executable and becomes it ([deployment.md](deployment.md#logs--builds)).

Back up by copying `pad.db` (with its `-wal` file, or after stopping the server). Schema changes ship as migrations that run on startup, so updating is `git pull && bun install` and a restart.

## On a small machine

It is one process, and starting builds the server into an executable first ([deployment.md](deployment.md#logs--builds)), which needs the clone to be writable; if it isn't, the server logs a warning and runs from source, holding more memory. Polling tabs cost almost no traffic: unchanged collections answer `304` ([Logs & builds](deployment.md#logs--builds)).

## On Railway + Cloudflare

The repo declares its Railway service and Cloudflare edge in `.infra/alchemy.run.ts`. Before applying it, set `SCRATCHPAD_DOMAIN` and `SCRATCHPAD_RAILWAY_REPO` to your own domain and fork. [deployment.md](deployment.md) has the steps.

## Connect your clients

```sh
pad login https://pad.example.com            # approve in the browser; CLI and MCP server use it from now on
# for headless scripts: create a scoped token in Account & access › Access tokens or `pad token create`
echo "$TOKEN" | pad login https://pad.example.com --token-stdin
pad agent add claude-code                    # optional: wire up a coding agent with its own narrow grant (see agents.md)
```

Hosted MCP clients (Claude on the web, desktop and phone, ChatGPT…) connect to `/mcp` on the API's origin, behind HTTPS. Only Claude's callbacks may receive a code until you list another client's redirect URI in `PAD_OAUTH_REDIRECTS` (see [remote-mcp.md](remote-mcp.md)).

## Signing in from a browser

Sign in with your username and password. The server exchanges them for a host-only `HttpOnly` session cookie (`SameSite=Strict`, `Secure` off loopback) that no script on the page can read. A browser stays signed in until it goes 30 days without use; **Account & access › Devices** lists active sessions and signs any out. **Account & access › Account** changes your password, which signs out your other browsers and leaves connected apps and access tokens working.

## A forgotten password

Someone with a higher role makes a link in **Account & access › Members › Reset password** and sends it to its person, who sets a new password with it and is signed in. It works once, for an hour, and a newer link, or changing the password, ends it. Members lists the links that can still be used, without their secrets, and revokes one sent by mistake. Using it signs out the account's other browsers and leaves connected apps and access tokens working.

The server sends no email, so nothing but the link says who is asking: **whoever opens it can sign in as that account**, the person who made it included. They can't do so unnoticed, since the old password stops working. The server's log has who made or revoked each link and when it was used.

An account nobody ranks above has nobody to ask, so its link comes from the server itself. Run this where the server runs, as the user it runs as and with its `PAD_DB` and `PAD_PUBLIC_URL`; the server may stay up:

```sh
bun src/server.ts reset-password                     # from a clone
docker exec <container> /app/pad-server reset-password
railway ssh -- /app/pad-services reset-password
```

It prints the link and nothing else changes until the link is used. With several such accounts, add the username.

## Restoring a removed account

An account that was removed, or that left, is kept for 30 days unless it was deleted immediately. **Account & access › Members** lists it with the date it is erased, and an admin restores it there: its notes, history, views, pins and password are back. Its sessions, connected apps, access tokens, share links and earlier backups are not; new backups start again. What was in its trash has the days left that it had when the account was removed.

Restoring takes a role ranked above the account's, as removing does: two accounts of the same rank can't restore each other.

## Back up, or move to another server

```sh
pad export backup.json         # every note with its history, views and pins
pad import backup.json         # into whichever server `pad login` points at; notes that exist are left as they are
```

**Account & access › Data & backups** in the app does the same. The file format is identical across deployments, so it is also how you move between instances. [export-format.md](../contracts/export-format.md) specifies it.

A server can also back itself up every 6 hours to any S3 bucket (MinIO, R2, Railway's…): set `PAD_BACKUP_BUCKET` and the rest in [storage.md](storage.md#configuration). [backups.md](backups.md) has how to restore one or all accounts.
