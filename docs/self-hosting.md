# Self-hosting

Scratchpad is one process and one SQLite file. Running it yourself means you own the notes: nothing leaves your machine unless you point a client at somewhere else.

**One deployment is one scratchpad.** There are no accounts: access is a single shared token (`PAD_TOKEN`), and everyone holding it reads and writes the same notes. Run one instance per person or team.

## Choose where it runs

| Where                      | Good for                            | What you do                                                             |
| -------------------------- | ----------------------------------- | ----------------------------------------------------------------------- |
| Your machine (loopback)    | one person, one computer            | `bun run start`; no token needed while it listens on `127.0.0.1`        |
| A server you control (VPS) | reaching it from phone and laptop   | Docker or a clone, behind HTTPS with `PAD_TOKEN` set; see below         |
| Railway                    | the same, without managing a server | the repo's Alchemy IaC in `.infra/`; see [deployment.md](deployment.md) |

## On your machine

```sh
git clone <your fork or this repo> && cd my-scratchpad
bun install
bun run start        # http://127.0.0.1:7777; the database is ~/.local/share/scratchpad/pad.db
```

## With Docker

The `Dockerfile` builds an image holding two executables: the server alone (`/app/pad-server`, the default), and the server with the MCP server over HTTP in the same process (`/app/pad-services`). It listens on every interface, so it needs a token, and keeps the database on `/data`:

```sh
docker build -t scratchpad .
docker run -d -p 7777:7777 -v scratchpad:/data -e PAD_TOKEN=<token> scratchpad
```

Put HTTPS in front of it as below. For remote MCP clients too (Claude's connectors, ChatGPT…), run `/app/pad-services` instead, which serves `/mcp` on the same origin as the API: `docker run -d -p 7777:7777 -v scratchpad:/data -e PAD_TOKEN=<token> scratchpad /app/pad-services`.

## On a server

1. Install [Bun](https://bun.sh), clone the repo and run `bun install`.
2. Create a token and keep it: `openssl rand -hex 32`.
3. Start it, binding a non-loopback address. The server refuses to do that without a token:

   ```sh
   PAD_HOST=0.0.0.0 PAD_TOKEN=<token> PAD_DB=/var/lib/scratchpad/pad.db bun run start
   ```

4. Put a reverse proxy with HTTPS (Caddy, nginx, Cloudflare Tunnel) in front. The token travels in a header, so never expose the plain HTTP port. The app also needs HTTPS to sign in: its session cookie is `Secure`, which a browser drops over plain http on any address but `localhost`. The proxy should pass the `Host` header through; if it can't, set `PAD_PUBLIC_URL` to the address people open.
5. Keep it running with your service manager. A systemd unit is enough: `ExecStart=/bin/sh <the clone>/scripts/start.sh server`, `WorkingDirectory=<the clone>`, a `PATH` that finds `bun`, and the variables above in `Environment=` or an `EnvironmentFile=`. The script builds the server into one executable and becomes it; `bun run start` does the same but stays resident above it ([deployment.md](deployment.md#logs--builds)).

Back up by copying `pad.db` (with its `-wal` file, or after stopping the server). Schema changes ship as migrations that run on startup, so updating is `git pull && bun install` and a restart.

## On a small machine

It is one process, and starting builds the server into an executable first ([deployment.md](deployment.md#logs--builds)), which needs the clone to be writable; if it isn't, the server logs a warning and runs from source, holding more memory. Polling tabs cost almost no traffic: unchanged collections answer `304` ([Logs & builds](deployment.md#logs--builds)).

## On Railway

The repo declares its Railway service and Cloudflare edge in `.infra/alchemy.run.ts`. Before applying it, set `SCRATCHPAD_DOMAIN` and `SCRATCHPAD_RAILWAY_REPO` to your own domain and fork. [deployment.md](deployment.md) has the steps.

## Connect your clients

```sh
pad login https://pad.example.com            # approve in the browser; CLI and MCP server use it from now on
# over SSH, with no browser: echo "$TOKEN" | pad login https://pad.example.com --token-stdin
pad agent add claude-code                    # optional: wire up a coding agent, signed in with its own narrow grant (see agents.md)
```

Hosted MCP clients (Claude on the web, desktop and phone, ChatGPT…) connect to the MCP server over HTTP: `bun run start:services` instead of `bun run start`, which serves `/mcp` on the API's origin, behind HTTPS. Only Claude's callbacks may receive a code until you list another client's redirect URI in `PAD_OAUTH_REDIRECTS` (see [remote-mcp.md](remote-mcp.md)).

Scripts that use `PAD_TOKEN` attribute their writes with `X-Pad-Author: <name>`, and may say where they come from ([http.md](http.md#who-and-where-from)); signed-in apps and agents write as who they were approved as.

## Signing in from a browser

The PWA asks for the token once, trades it for a session cookie no script on the page can read, and doesn't keep the token. A browser that isn't signed in gets a sign-in screen at whatever address it opened, and asks the server for nothing until it is. A browser stays signed in until it goes 30 days without use; Settings › Signed-in devices lists them and signs any out.

## Change the token

Do this if the token may have leaked, and once after upgrading from a version whose PWA kept it in the browser's storage (before sessions, anything running on the page could read it):

1. Make a new one: `openssl rand -hex 32`.
2. Set it as `PAD_TOKEN` where the server runs (on Railway, the service's variables) and restart or redeploy. Every browser is signed out. Connected apps (`pad login`, MCP connectors) are signed out too: their tokens are keyed by it.
3. Run `pad login <url>` again on each machine (a changed `PAD_TOKEN` ends every browser sign-in and every app signed in with OAuth, and signs `pad` out), and update any script, app or MCP configuration that has the old one.
4. Sign each browser in again.

## Back up, or move to another server

```sh
pad export backup.json         # every note with its history, saved searches and pins
pad import backup.json         # into whichever server `pad login` points at; notes that exist are left as they are
```

Settings → Data in the app does the same. The file is the same whichever way a server is run, so it is also how you move between a self-hosted server and a hosted one, in either direction. [export-format.md](export-format.md) specifies it.

A server can also back itself up every 6 hours to any S3 bucket (MinIO, R2, Railway's…): set `PAD_BACKUP_BUCKET` and the rest in [backups.md](backups.md), which also has how to restore one.
