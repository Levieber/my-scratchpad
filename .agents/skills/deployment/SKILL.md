---
name: deployment
description: Configuration, environment variables, builds, and Railway IaC for my-scratchpad. Use when touching src/config/, .railway/railway.ts, package.json start/build scripts, Dockerfile, /data volume, PAD_TOKEN, backups, or anything about deploying or pad login.
---

# Deployment

Every change to deploy, runtime config, or backups is also a risky change: **load `risky-change` before starting.** Deep reference: `docs/deployment.md`, `docs/backups.md`, and `docs/remote-mcp.md`.

## Environment variables & config

1. Read env vars **only** in `src/config/` (`server.ts`, `client.ts`, `mcp-http.ts`; shared helpers in `env.ts`) via Effect `Config`.
   - Wrap optional vars in `Config.option` so a malformed value stops startup rather than falling back silently.
   - Wrap secrets/tokens in `Redacted` so they never appear in logs.
   - Keep `PAD_TOKEN` mandatory whenever binding to a non-loopback host.
2. Whenever adding or changing an env var, update:
   - `src/config/` + `test/config.test.ts`
   - `.env.example`
   - The env table in `docs/deployment.md`

## Builds, runtime & memory rules

- **Prebuilt executables in production**: `scripts/start.sh` (from clone) and `Dockerfile` (Railway) compile `dist/pad-server` and `dist/pad-services` (`scripts/builds.ts`). **Never** let the running server bundle HTML/Tailwind in-process, and never ship source/bundler in the runtime Docker stage.
- **Single container process (`src/services.ts`)**: API (`PORT`) and HTTP MCP (`PAD_MCP_PORT`, default 7778, loopback to API) share one process because Railway bills Bun's runtime per container. The MCP port is loopback only: the API hands `/mcp` and `/.well-known/oauth-protected-resource*` to it (`src/server/mcp-proxy.ts`), so connectors use the API's origin, which is also their authorization server. No second Railway domain.
- **Measure memory as Railway bills it**: container cgroup `memory.current` (page cache included, executable evicted first) — not RSS or `docker stats`.
- **Polled collections stay cheap**: list, tags, views, and pins keep weak `ETag` / `304` handling (`polled` in `src/server/http.ts`, `test/e2e/polling.test.ts`).
- **Graceful shutdown**: SIGINT/SIGTERM must exit `0` (`src/server/serve.ts`) so redeploys never look like crashes.

## Railway IaC checklist

- Infrastructure lives in `.railway/railway.ts` (its own mini-project with its own `package.json`/`bun.lock`). **Do not** add `railway.json` or `railway.toml`.
- Single service `web`, **exactly 1 replica** (1 GB SQLite volume at `/data` + in-memory MCP OAuth codes).
- Keep `PAD_TOKEN` and `PAD_OAUTH_REDIRECTS` under `preserve()` (never in repo); keep `PAD_BACKUP_*` referencing the `storage` bucket via `ref(storage, …)`; keep the volume's region explicit.
- After editing `.railway/`, `Dockerfile`, or `scripts/*.sh`:
  ```sh
  bun install --cwd .railway
  bun run lint:iac
  ```
- **Preview before applying**: run `railway config plan` (read-only), show the plan to the user, and run `railway config apply` **only after explicit user confirmation**.
- **Never push `main`** (pushing `main` deploys to Railway).
