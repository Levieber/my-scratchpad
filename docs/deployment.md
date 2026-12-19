# Configuration and deployment

Reference for environment variables, production logs, build scripts, and Railway setup. Operational rules and the checklist for changing config or Railway IaC live in [`.agents/skills/deployment/SKILL.md`](../.agents/skills/deployment/SKILL.md) (and [`.agents/skills/risky-change/SKILL.md`](../.agents/skills/risky-change/SKILL.md)).

## Configuration

Every variable is read in `src/config/` (`env.ts` has what the configs share), as Effect `Config`: a value that is set but malformed (`PAD_PORT=abc`) stops startup with the reason instead of being used, an empty one counts as unset, and tokens are `Redacted`, so they never show in a log.

| Var                    | Default                                                       |                                                                                                                        |
| ---------------------- | ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `PAD_PORT` / `PORT`    | 7777                                                          | `PORT` (set by Railway) also switches the bind host to `0.0.0.0`                                                       |
| `PAD_HOST`             | 127.0.0.1                                                     |                                                                                                                        |
| `PAD_DB`               | `~/.local/share/scratchpad/pad.db`                            | `/data/pad.db` on Railway                                                                                              |
| `PAD_TOKEN`            | –                                                             | server: required when not on loopback; clients: the token to send                                                      |
| `PAD_MAX_IMPORT_BYTES` | 67108864 (64 MiB)                                             | server: the most one import may send (`POST /api/import`, over it `413`)                                               |
| `PAD_TZ`               | `UTC`                                                         | server: the time zone a recurring note's day is read in when its own `tz:` names none (IANA, e.g. `America/Sao_Paulo`) |
| `PAD_PUBLIC_URL`       | `https://$RAILWAY_PUBLIC_DOMAIN`, else each request's address | server: the origin share links are on (no path)                                                                        |
| `PAD_BACKUP_*`         | – (no backups)                                                | server: the bucket backups go to; see [backups.md](backups.md)                                                         |
| `PAD_URL`              | from `pad login`, else local                                  | clients only                                                                                                           |
| `PAD_AUTHOR`           | `pad`: `human` / `claude-code`; MCP: the client's own name    | attribution on writes; set, it wins over the MCP client's name                                                         |
| `NODE_ENV`             | –                                                             | `production` disables HMR and builds the PWA at start (see below)                                                      |

Clients (CLI, MCP server) prefer `pad login <url>`, which signs in through the browser (OAuth with a loopback redirect and PKCE: no token is typed or pasted) and writes the sign-in to `~/.config/scratchpad/config.json` (mode 600); the access token lasts an hour and is replaced from the refresh token on use, by whichever of `pad` and the MCP server needs it first. `pad login <url> --token-stdin` reads `PAD_TOKEN` from stdin instead, for SSH and scripts (a token is never taken as an argument, where it would land in shell history and `ps`). Env vars override the file, so `PAD_TOKEN` still works everywhere. `pad logout` ends the sign-in at the server too.

The MCP server over HTTP (`src/mcp-http.ts`, for hosted MCP clients such as Claude's connectors, see [remote-mcp.md](remote-mcp.md)) is a client too: `PAD_URL` and `PAD_TOKEN` (required) say which API it calls. It also reads:

| Var                     | Default                                         |                                                                                                                                                          |
| ----------------------- | ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PORT` / `PAD_MCP_PORT` | 7778                                            | `PORT` first (the platform's), and it binds `0.0.0.0`; `PAD_HOST` overrides                                                                              |
| `PAD_MCP_URL`           | `https://$RAILWAY_PUBLIC_DOMAIN`, else loopback | the origin clients reach it at (no path): the OAuth issuer and resource                                                                                  |
| `PAD_OAUTH_SECRET`      | derived from `PAD_TOKEN`                        | signs the clients' tokens; a new one signs every client out                                                                                              |
| `PAD_OAUTH_REDIRECTS`   | Claude's two callbacks                          | the exact redirect URIs codes may go to, comma-separated; set, it replaces the default (loopback `http://` is always allowed); a bad entry stops startup |

In one process with the API (`src/services.ts`, `/app/pad-services`) it never sees `PORT` or `RAILWAY_PUBLIC_DOMAIN`, which are the API's: it listens on `PAD_MCP_PORT` (else 7778), needs `PAD_MCP_URL` for its own https origin, and calls the API at `http://127.0.0.1:<the API's port>` whatever `PAD_URL` says.

## Logs

With `NODE_ENV=production` (Railway) the server logs one JSON object per line: a `request` line per request (`requestId`, `method`, `path`, `status`, `durationMs`; no query string, no token) and the cause of every failure, all sharing the `requestId` that is also the response's `x-request-id` header and, when Railway sent one, its `x-railway-request-id`. Find the error behind a 5xx from the platform's access log:

```sh
railway logs --json | jq -c 'select(.annotations.requestId == "<id>")'
railway logs --json | jq -c 'select(.level == "ERROR")'
```

Locally the log stays human-readable.

## Running

- `bun run dev`: HMR, and the browser's console streamed to the terminal.
- `bun run start` (`sh scripts/start.sh server`): sets `NODE_ENV=production`, builds the server into one executable with bytecode and the PWA inside it (`dist/pad-server`), and `exec`s it. It builds at every start, so a pulled change is never served as the old build; if the build fails it runs `bun src/server.ts` instead, which builds the PWA into `dist/web` in a child process and serves it from disk (`src/server/pwa-build.ts`). Never let Bun bundle the HTML import inside the server process: the bundler and Tailwind's compiler would stay resident.
- `bun run start:mcp` (`sh scripts/start.sh mcp`): the MCP server over HTTP, built and run the same way (`dist/pad-mcp`).
- `bun scripts/build.ts services`: both in one executable (`dist/pad-services`, `src/services.ts`). Either failing to start ends the process; a signal stops both.
- In the `Dockerfile`'s image the executables are compiled at build time and started as they are (`/app/pad-server`, the default; `/app/pad-services`, what Railway runs). `scripts/start.sh` is for running from a clone, and a service manager should call it directly: `bun run` would stay resident beside the server.
- **Which build is running**: every build says the commit it was built from (`buildInfo` in `scripts/builds.ts`, defined as `PAD_BUILD` and read through `src/shared/build.ts`): Railway's `RAILWAY_GIT_COMMIT_SHA`, else `PAD_COMMIT`, else the checkout's `git rev-parse HEAD`; run from source, it is `dev`. The `Dockerfile` takes both as an `ARG`, since its build stage has no `.git`. The server answers it in `GET /api/health` (`version`), `pad status` prints it, and the PWA shows its own in the rail's footer and both in Settings, About, while a toast, on every page, says when a page left open was built from another commit than the server (a deploy, or a rollback) and offers to reload.
- `bun run build`: the PWA into `dist/web`, in chunks, to inspect it. `scripts/builds.ts` holds what each build bundles; the tests build from it, so what they check is what ships.
- SIGINT/SIGTERM (a redeploy) shut down gracefully and exit 0 (`teardown` in `src/server/serve.ts`); a non-zero exit would make every redeploy look like a crash.

## Memory and egress

Railway bills memory held and traffic out, so these choices stand until a measurement says otherwise:

- **Measure as Railway does**: the container's cgroup `memory.current`, page cache included, with the executable evicted from the cache first (a fresh host). Not RSS, not `docker stats`. Bun's runtime is most of it and is paid once per container.
- **One process for the API and the MCP server** (`src/services.ts`), for that reason. The MCP server keeps its own port and origin, so its OAuth pages never share an origin with the PWA.
- **Prebuilt executables**, so neither the bundler nor the source reaches the running container.
- **Polled collections answer 304.** The list, tags, views and pins, polled every 5 s, carry a weak `ETag` (SQLite's `total_changes()` and `data_version` plus an id per start, `src/server/storage/version.ts`) and answer `If-None-Match` with `304` without reading a note (`polled` in `src/server/http.ts`). Any write moves it, which errs on the safe side. `test/e2e/polling.test.ts` holds it.
- **No compression in the app**: Railway's edge compresses; hashed JS and CSS are `immutable`. Behind a proxy that doesn't compress, add it to the proxy.
- **The export isn't streamed**: it reads in one transaction so its pages agree, and holding SQLite's one connection during a slow download would stall every other request.

## Railway

Infrastructure as Code in `.railway/railway.ts`; `.railway/package.json` pins the `railway/iac` DSL and `.railway/` is its own mini-project (own tsconfig, ignored by the root tsconfig and knip). The service is built from the `Dockerfile`: a build stage with Bun (pinned to match `packageManager`; see [`.agents/skills/dependencies/SKILL.md`](../.agents/skills/dependencies/SKILL.md)), the dependencies and the source compiles `dist/pad-server` and `dist/pad-services` (`scripts/builds.ts`), and the image keeps only those two on Debian slim. `.dockerignore` lets in only what the build stage copies.

It declares one service, `web`, deployed from `github.com/Levieber/my-scratchpad` on every push to `main`: the image's `/app/pad-services`, the API and the PWA on the `PORT` Railway gives it, and the MCP server over HTTP for hosted MCP clients ([remote-mcp.md](remote-mcp.md)) on `PAD_MCP_PORT` (7778), each behind a domain of its own. One process rather than a service each, because Railway counts Bun's runtime once per container ([Memory and egress](#memory-and-egress)). It has:

- a 1 GB volume at `/data` holding the SQLite file — that volume _is_ the database, so exactly one replica;
- a `/api/health` healthcheck, which reads the database: a deploy whose volume can't be queried never goes live (see [Observability](architecture.md#observability));
- `PAD_TOKEN` via `preserve()`: set once in Railway, never in the repo. The server refuses to start publicly without it;
- a storage bucket, `storage` (region `iad`, beside the volume), that the server backs the database up to every 6 hours under `backups/` ([backups.md](backups.md)). The `PAD_BACKUP_*` variables are references to the bucket's own, so its keys are never copied by hand. The volume's region is written in too: left out, a plan reads it as a change to the volume;
- for the MCP server, `PAD_MCP_URL` (its domain's https origin, its OAuth issuer) and `PAD_OAUTH_SECRET` via `preserve()`. The one replica holds its authorization codes in memory too. It calls the API over loopback: no egress, and no private network needed. The healthcheck is the API's; the MCP server failing to start ends the process, so a deploy fails with it.

```sh
bun install --cwd .railway                       # once, to fetch the DSL package
railway link                                     # or `railway init -n scratchpad` for a new project
railway config plan                              # read-only: exactly what would change
railway config apply                             # changes the live project — confirm first

TOKEN=$(openssl rand -hex 32); echo "$TOKEN"     # first deploy only; keep it, it's your login
railway variables --service web --set "PAD_TOKEN=$TOKEN"
railway domain --service web
pad login https://<domain>                        # CLI and MCP now use Railway (approve in the browser, signed in with "$TOKEN")

# remote MCP clients, once: a second domain, targeting port 7778. The CLI generates one
# Railway domain per service, so this one comes from the dashboard: web → Settings → Networking →
# Generate Domain, port 7778.
railway domain update <that domain> --service web --domain <name>
railway variables --service web --set "PAD_MCP_URL=https://<that domain>" \
  --set "PAD_OAUTH_SECRET=$(openssl rand -hex 32)"  # then give https://<that domain>/mcp to the client
```

`railway config plan` never changes anything. `railway config apply` does, so read the plan first.

Schema changes ship with the code: named migrations run on startup (see [architecture.md](architecture.md#storage-and-migrations)). A change to the deploy is a [risky change](../.agents/skills/risky-change/SKILL.md).
