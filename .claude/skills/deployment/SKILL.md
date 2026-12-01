---
name: deployment
description: Configuration, environment variables and Railway for my-scratchpad. Use when touching src/config/, .railway/railway.ts, package.json start/build scripts, the /data volume, PAD_TOKEN, or anything about deploying, the Dockerfile or `pad login`.
---

# Deployment

The detail is in `docs/deployment.md`. Update it in the same change when something here moves.

- Every env var is read in `src/config/` (`server.ts`, `client.ts`, `mcp-http.ts`; `env.ts` has what they share) (`PAD_PORT`/`PORT`, `PAD_HOST`, `PAD_DB`, `PAD_TOKEN`, `PAD_MAX_IMPORT_BYTES`, `PAD_PUBLIC_URL`, `PAD_URL`, `PAD_AUTHOR`, `NODE_ENV`, the bucket's `PAD_BACKUP_*` (`docs/backups.md`); for the MCP server over HTTP, `mcp-http.ts`: `PAD_MCP_PORT`, `PAD_MCP_URL`, `PAD_OAUTH_SECRET`). Add new ones there (as Effect `Config`; wrap optional ones in `Config.option`, so a malformed value fails rather than falling through to a default) and to the table in the doc and `.env.example`.
- From a clone, production runs `sh scripts/start.sh server` (= `bun run start`; the systemd unit calls the script itself, since `bun run` would stay resident beside the server, ~10 MB): it builds `dist/pad-server`, one executable with bytecode and the PWA in chunks inside it (`scripts/builds.ts`), and `exec`s it; ~10 MB less than from source. A failed build falls back to `bun src/server.ts`, which in production builds the PWA into `dist/web` in a child process and serves it from disk (`src/server/pwa-build.ts`); never let Bun bundle the HTML import in the server process, which keeps ~80 MB. The page prefetches its lazy chunks (`builtFiles` in `src/server/pages.ts`) so the service worker has them offline. Polled collections (list, tags, views, pins) answer 304 to `If-None-Match` (`polled` in `src/server/http.ts`); the numbers are in `docs/deployment.md`.

## Railway

- Infrastructure as Code in `.railway/railway.ts`; `.railway/package.json` pins the DSL. Don't add `railway.json`/`railway.toml` (deprecated, stop being read on 2026-12-01) The service builds from the `Dockerfile` (multi-stage: the Bun `packageManager` names, pinned there too (`docs/dependencies.md`), compiles `dist/pad-server` and `dist/pad-services`; the image keeps only them) and starts `/app/pad-services`; never let the running container compile or carry the source.
- Pushing `main` deploys (`source: github(...)`). **Never push unless the user asks.**
- The 1 GB volume at `/data` is the whole database: one replica only. The server backs it up every 6 hours to the `storage` bucket under `backups/` (export archives; `docs/backups.md`, restore steps included); `PAD_BACKUP_*` are `ref(storage, …)`, never copied keys. `PAD_TOKEN` uses `preserve()` and never goes in the repo.
- One service, `web`: `/app/pad-services` (`src/services.ts`) runs the API on Railway's `PORT` and the MCP server over HTTP for claude.ai's connectors (`docs/claude-ai.md`) on `PAD_MCP_PORT` (7778, its own domain) in one process, because Railway counts each container's memory page cache included and Bun's runtime is most of it (~85 MB per container; "Per container, as Railway counts it" in `docs/deployment.md`). The MCP half never sees `PORT` or `RAILWAY_PUBLIC_DOMAIN` and calls the API over loopback; `PAD_MCP_URL` and `PAD_OAUTH_SECRET` via `preserve()`. Measure memory as Railway does (cgroup `memory.current` with the executable evicted from the page cache), not RSS or `docker stats`.
- `railway config plan` changes nothing. `railway config apply` changes the live project: show the user the plan and get their confirmation before running it.
- Typecheck the IaC with `node_modules/.bin/tsc -p .railway` after editing it.
