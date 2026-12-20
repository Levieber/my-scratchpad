# Configuration and deployment

Environment variables, production runtime choices, and Railway setup. Operational checklist: [`.agents/skills/deployment/SKILL.md`](../.agents/skills/deployment/SKILL.md).

## Configuration

Every env var is read in `src/config/` via Effect `Config` (malformed values fail startup; empty counts as unset; tokens are `Redacted`).

| Var                    | Default                                         | Notes                                                                             |
| ---------------------- | ----------------------------------------------- | --------------------------------------------------------------------------------- |
| `PAD_PORT` / `PORT`    | 7777                                            | `PORT` (Railway) also binds `0.0.0.0`                                             |
| `PAD_HOST`             | `127.0.0.1`                                     |                                                                                   |
| `PAD_DB`               | `~/.local/share/scratchpad/pad.db`              | `/data/pad.db` on Railway                                                         |
| `PAD_TOKEN`            | –                                               | Server: required off loopback. Clients: bearer token                              |
| `PAD_MAX_IMPORT_BYTES` | `67108864` (64 MiB)                             | `POST /api/import` cap (`413` above)                                              |
| `PAD_TZ`               | `UTC`                                           | Default IANA zone for recurring notes                                             |
| `PAD_PUBLIC_URL`       | `https://$RAILWAY_PUBLIC_DOMAIN`, else req host | Origin for share links and OAuth (no path)                                        |
| `PAD_BACKUP_*`         | – (disabled)                                    | Bucket backup settings ([backups.md](backups.md))                                 |
| `PAD_OAUTH_REDIRECTS`  | Claude's callbacks                              | Comma-separated exact URIs; replaces default (loopback `http://` always allowed)  |
| `PAD_URL`              | from `pad login`, else local                    | Clients only                                                                      |
| `PAD_AUTHOR`           | `pad`: `human`; MCP: client name                | Attribution fallback (credential's own author wins)                               |
| `PAD_AGENT`            | –                                               | Clients: use `pad agent add <name>` sign-in only (ignores `PAD_URL`/`PAD_TOKEN*`) |
| `PAD_MODEL`            | –                                               | `pad` only: AI model id recorded on writes (`--model` wins)                       |
| `NODE_ENV`             | –                                               | `production` disables HMR and uses prebuilt bundles                               |

Clients prefer `pad login <url>` (OAuth + PKCE, stored `0600` in `~/.config/scratchpad/config.json`) or `--token-stdin` (never a CLI arg). `pad` never reads a `.env` file in cwd.

## Logs & builds

In production (`NODE_ENV=production`), logs are one JSON line per event sharing `requestId` (`x-request-id` / `x-railway-request-id`), with no query strings or tokens:

```sh
railway logs --json | jq -c 'select(.annotations.requestId == "<id>")'
railway logs --json | jq -c 'select(.level == "ERROR")'
```

- **Prebuilt binaries** (`scripts/builds.ts`): `Dockerfile` and `scripts/start.sh` compile `dist/pad-server` and `dist/pad-services` so Bun's bundler and Tailwind never stay resident in the container.
- **Single container process** (`src/services.ts`): API + remote MCP (`/mcp`) share one process and `PORT` to minimize Railway memory billing (measure cgroup `memory.current`, not RSS).
- **Cheap polling & egress**: polled endpoints return weak `ETag`/`304` (SQLite version token); Railway's edge compresses responses; export runs non-streamed in one transaction so pages agree.
- **Graceful shutdown**: SIGINT/SIGTERM exit `0` so redeploys don't look like crashes.

## Railway

IaC lives in `.railway/railway.ts` (own `package.json`, `bun.lock`, `tsconfig.json`). One service `web`, **1 replica** (1 GB SQLite volume at `/data`), `/api/health` check, `storage` bucket (`PAD_BACKUP_*` via `ref(storage, …)`), and `PAD_TOKEN` / `PAD_OAUTH_REDIRECTS` under `preserve()`.

```sh
bun install --cwd .railway
railway config plan              # read-only diff
railway config apply             # confirm plan first
```

Schema migrations run on startup ([architecture.md](architecture.md#storage-and-migrations)). Deploy changes are risky changes ([`.agents/skills/risky-change/SKILL.md`](../.agents/skills/risky-change/SKILL.md)).
