# Configuration and deployment

Environment variables, production runtime choices, security headers, and unified Railway + Cloudflare IaC. Operational checklist: [`.agents/skills/deployment/SKILL.md`](../.agents/skills/deployment/SKILL.md).

## Configuration

Every env var is read in `src/config/` via Effect `Config` (malformed values fail startup; empty counts as unset; tokens are `Redacted`).

| Var                    | Default                                         | Notes                                                                                                       |
| ---------------------- | ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `PAD_PORT` / `PORT`    | 7777                                            | `PORT` (Railway) also binds `0.0.0.0`                                                                       |
| `PAD_HOST`             | `127.0.0.1`                                     |                                                                                                             |
| `PAD_DB`               | `~/.local/share/scratchpad/pad.db`              | `/data/pad.db` on Railway                                                                                   |
| `PAD_SETUP_TOKEN`      | generated on boot                               | Optional override for first-run owner setup; generated and logged once when unset                           |
| `PAD_MAX_IMPORT_BYTES` | `67108864` (64 MiB)                             | `POST /api/import` cap (`413` above)                                                                        |
| `PAD_MAX_FILE_BYTES`   | `10485760` (10 MiB)                             | The most one file may hold as it is sent, an image before it is converted (`413` above)                     |
| `PAD_FILE_QUOTA_BYTES` | `1073741824` (1 GiB)                            | The most each account's files may hold together as they are kept, images converted                          |
| `PAD_TZ`               | `UTC`                                           | Default IANA zone for recurring notes                                                                       |
| `PAD_PUBLIC_URL`       | `https://$RAILWAY_PUBLIC_DOMAIN`, else req host | Origin for share links and OAuth (no path)                                                                  |
| `PAD_TRUST_CF_PROXY`   | `false`                                         | Set to `1`/`true` only behind Cloudflare so `clientKey` reads `CF-Connecting-IP`                            |
| `PAD_BACKUP_*`         | – (disabled)                                    | The bucket for backups and files ([storage.md](storage.md#configuration)); without it, no backups           |
| `PAD_FILE_*`           | the backups' bucket                             | A bucket for files alone ([storage.md](storage.md#configuration))                                           |
| `PAD_REPLACES_SERVER`  | –                                               | The id of the server whose bucket this one takes over ([storage.md](storage.md))                            |
| `PAD_OAUTH_REDIRECTS`  | Claude's callbacks                              | Comma-separated exact URIs; replaces default (loopback `http://` always allowed)                            |
| `PAD_URL`              | from `pad login`, else local                    | Clients only                                                                                                |
| `PAD_AUTHOR`           | `pad`: `human`; MCP: client name                | Attribution fallback (credential's own author wins)                                                         |
| `PAD_AGENT`            | –                                               | Clients: use `pad agent add <name>` sign-in only (ignores `PAD_TOKEN*`, refuses another server's `PAD_URL`) |
| `PAD_MODEL`            | –                                               | `pad` only: AI model id recorded on writes (`--model` wins)                                                 |
| `NODE_ENV`             | –                                               | `production` disables HMR and uses prebuilt bundles                                                         |

Clients use `pad login <url>` (OAuth + PKCE, stored `0600` in `~/.config/scratchpad/config.json`) or scoped personal access tokens (`pad token create`, passed via `PAD_TOKEN` / `--token-stdin`, never a CLI arg). `pad` never reads a `.env` file in cwd.

### Client IP & rate limiting

- Without `PAD_TRUST_CF_PROXY`, `CF-Connecting-IP` is ignored so direct callers cannot spoof it.
- `X-Forwarded-For` reads the **right-most** hop appended by the edge proxy (such as Railway), ignoring client-controlled left-most entries.
- IPv6 addresses are masked to their `/64` prefix (IPv4-mapped `::ffff:a.b.c.d` unwraps to IPv4) so one host cannot rotate addresses inside its allocation.

### Security headers

`src/app/server/security-headers.ts` applies baseline headers across API routes, errors, HTML pages, and static assets (toggle any header individually in `SECURITY_POLICY`):

- `Strict-Transport-Security: max-age=31536000` (non-loopback HTTPS only; omits `includeSubDomains` and `preload` so sibling subdomains stay unaffected).
- `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()`.
- `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Resource-Policy: same-origin` (`/.well-known/*` exempted as `cross-origin` for OAuth metadata), `Origin-Agent-Cluster: ?1`, `X-Frame-Options: DENY`, `X-Permitted-Cross-Domain-Policies: none`, `X-DNS-Prefetch-Control: off`, `X-XSS-Protection: 0`.
- `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'` on API/non-HTML responses (HTML shells keep their own policy in `src/app/server/pages.ts`).
- `Server` and `X-Powered-By` are stripped. Authenticated `/api/*` responses default to `Cache-Control: private, no-store` when no explicit `Cache-Control` is already set.
- `Cross-Origin-Embedder-Policy`, `X-Download-Options`, and `Expect-CT`/HPKP are intentionally not adopted.

## Logs & builds

In production (`NODE_ENV=production`), logs are one JSON line per event sharing `requestId` (`x-request-id` / `x-railway-request-id` / `cf-ray`). A request's line has its `method` and:

| Field        | What it says                                                                              |
| ------------ | ----------------------------------------------------------------------------------------- |
| `route`      | the route's pattern (`/api/notes/:id`), never the address; `*` for one that doesn't exist |
| `status`     | the HTTP status, with the error's `code` and `rule` when refused                          |
| `client`     | `pwa`, `pad`, `mcp` or `raycast`; `unknown` for anything else                             |
| `operation`  | the `pad` command or MCP tool the request is for, when it says (`X-Pad-Operation`)        |
| `durationMs` | the whole request; `dbMs` is the part spent in the database                               |

Accounts, notes, searches and tokens are never in it (`test/shared/server/observability.test.ts`). Find a request by its id, which its response carries as `x-request-id` and the clients show with an error ([clients.md](clients.md)):

```sh
railway logs --json | jq -c 'select(.annotations.requestId == "<id>")'
railway logs --json | jq -c 'select(.level == "error")'
```

Every line has `message`, `level`, `timestamp` and `annotations`, from the start (`server failed` when it can't) to `server stopped`:

- **Levels:** `INFO`, `WARN` and `ERROR` as the server writes them, in lower case as Railway hands them back.
- **By message:** `request` is the only one with the fields in the table. `tool` is one call of a tool on the remote MCP server: `tool`, `ok`, the error's `code` and `durationMs`, under the `requestId` that the requests it made to the API share. A local MCP server logs nothing: its calls show only as those requests. `job` is one run of a background job (`migrations`, at each start; `backup`, `recurring`, `trash`) with `ok` and `durationMs`. What jobs did (`backup taken`, `recurring notes made`, `trash emptied`), sign-ins (`oauth …`) and errors (`unhandled`, `database unavailable`) each have their own `annotations`, and lines written while handling a request also have its `requestId`.
- **More than a request's line says:** the trash and recurring jobs name the account's id, a skipped recurring note names its id and its `into:` value, `oauth …` lines name the app and its redirect addresses, and the first start prints the setup token once unless `PAD_SETUP_TOKEN` is set.
- **Plain text, which the server can't format:** a crash of Bun itself, and what the build in `scripts/start.sh` prints when it fails. In development, every line is.

**A summary of a period:** requests, refusals, errors and slow requests by route, client and command or tool, why they failed, and the jobs.

```sh
bun run logs:summary --since=7d --slow=300                    # from Railway, every deployment of the period
bun run logs:summary --since=7d --save=$HOME/logs-before.jsonl   # and keep a baseline, outside the repository
bun run logs:summary ~/logs-before.jsonl                      # a saved log, or any on stdin
```

For another question, ask Railway in its query language ([RailQL](https://docs.railway.com/observability/railql)); a field of `annotations` is `@annotations.<name>`:

```sh
railway observability query 'logs{message="request"} rollup histogram(@annotations.dbMs) by @annotations.route | p95' --since 7d --step 0
railway observability query 'logs{level=error}' --since 1d
```

`railway logs` suits following a request or a deploy: it reads one deployment, and only its last 500 lines unless `--lines` asks for more. Railway deletes logs after a time that depends on the plan: its [log retention](https://docs.railway.com/observability/logs#log-retention) has the current figures, so save a baseline before then.

- **Prebuilt binaries** (`scripts/builds.ts`): `Dockerfile` and `scripts/start.sh` compile `dist/pad-server` and `dist/pad-services` so Bun's bundler and Tailwind never stay resident in the container.
- **Single container process** (`src/services.ts`): API + remote MCP (`/mcp`) share one process and `PORT` to minimize Railway memory billing (measuring it: [`.agents/skills/performance/SKILL.md`](../.agents/skills/performance/SKILL.md)).
- **Cheap polling & egress**: polled endpoints return weak `ETag`/`304` (SQLite version token); Railway's edge compresses responses; export runs non-streamed in one transaction so pages agree.
- **Graceful shutdown**: SIGINT/SIGTERM exit `0` so redeploys don't look like crashes.

## Infrastructure as Code (Alchemy)

Unified TypeScript IaC lives in `.infra/alchemy.run.ts` (isolated `package.json`, `bun.lock`, `bunfig.toml`, `tsconfig.json`), declaring both:

- **Railway** (`@alchemy.run/railway`): `scratchpad` project, `web` service (`Dockerfile`, `/app/pad-services`, `/api/health`, `publicDomain: false`), `/data` volume, `storage` backup bucket, and custom domain. `Project`, `Volume`, and `Bucket` carry `RemovalPolicy.protect()` so Alchemy refuses to plan a deletion or replacement.
- **Cloudflare** (`@alchemy.run/cloudflare`): proxied CNAME (supports subdomains and apex via CNAME flattening) pointing at Railway's custom-domain target, plus host-scoped (`http.host eq "<domain>"`) WAF, rate-limit, and edge cache rulesets. Note: each Cloudflare Ruleset resource owns its zone phase entrypoint — review existing dashboard rules before deploying.

### Required tokens (least privilege)

- **Railway** (`RAILWAY_API_TOKEN`): workspace or project API token scoped to the `scratchpad` project.
- **Cloudflare** (`CLOUDFLARE_API_TOKEN`, with `CLOUDFLARE_ACCOUNT_ID`): API token scoped to the single target zone with `Zone:Read`, `DNS:Edit`, `Firewall Services:Edit`, `Zone WAF:Edit`, and `Cache Rules:Edit`.

### Required environment variables

| Var                                | Purpose                                                                                           |
| ---------------------------------- | ------------------------------------------------------------------------------------------------- |
| `SCRATCHPAD_DOMAIN`                | Public hostname (e.g. `pad.example.com` or apex `example.com`)                                    |
| `SCRATCHPAD_CF_ZONE`               | Cloudflare zone name (defaults to `SCRATCHPAD_DOMAIN`)                                            |
| `SCRATCHPAD_RAILWAY_REPO`          | GitHub repository (defaults to `Levieber/my-scratchpad`)                                          |
| `SCRATCHPAD_RAILWAY_BRANCH`        | Branch to deploy (defaults to `main`)                                                             |
| `SCRATCHPAD_RAILWAY_VOLUME_ID`     | Existing Railway volume UUID to reference read-only via `Volume.lookup` (never recreates `/data`) |
| `SCRATCHPAD_RAILWAY_VOLUME_REGION` | Railway volume region for new volumes (defaults to `us-east4-eqdc4a`)                             |
| `SCRATCHPAD_RAILWAY_BUCKET_REGION` | Railway backup bucket region (defaults to `iad`)                                                  |
| `SCRATCHPAD_ORIGIN_CNAME`          | Optional bootstrap fallback if Railway has not returned a CNAME yet                               |

### Commands & safe adoption

```sh
bun install --cwd .infra
bun --cwd .infra run plan          # read-only diff
bun --cwd .infra run deploy --adopt  # adopt existing resources; verify plan first!
bun --cwd .infra run drift         # detect out-of-band dashboard drift
```

1. **Rehearse adoption:** run `alchemy deploy --adopt` against a throwaway Railway project before applying to production. Verify the plan shows existing `project`, `/data` volume, and `storage` bucket resources as **adopted** (never created or replaced).
2. **Verify edge:** check `/api/health` on the custom domain, confirm `publicDomain: false` leaves no Railway-generated `*.up.railway.app` domain exposing the origin, and scan the live domain with MDN HTTP Observatory (target: **A+**).
3. **Rollback:** set `publicDomain: true` (or restore the desired commit) and run `alchemy deploy` if the custom domain or edge rules need to be bypassed.

Schema migrations run on startup ([architecture.md](architecture.md#storage-and-migrations)). Deploy changes are risky changes ([`.agents/skills/risky-change/SKILL.md`](../.agents/skills/risky-change/SKILL.md)).
