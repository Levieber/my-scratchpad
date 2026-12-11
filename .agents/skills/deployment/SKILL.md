---
name: deployment
description: Configuration, environment variables and Railway for my-scratchpad. Use when touching src/config/, .railway/railway.ts, package.json start/build scripts, the Dockerfile, the /data volume, PAD_TOKEN, or anything about deploying or `pad login`.
---

# Deployment

The detail is in `docs/deployment.md`. Update it in the same change when something here moves. A change to the deploy is a risky change: load the `risky-change` skill.

- **Env vars** are read only in `src/config/` (`server.ts`, `client.ts`, `mcp-http.ts`; `env.ts` shared), as Effect `Config`; optional ones in `Config.option`, so a malformed value fails instead of falling back. A new one also goes in the doc's table and `.env.example`.
- **Running**: production is a prebuilt executable (`scripts/start.sh` from a clone; the `Dockerfile` compiles `dist/pad-server` and `dist/pad-services` at build time). Never let the server process bundle the PWA, nor the running container compile or carry the source.
- **Memory** is measured as Railway bills it: cgroup `memory.current`, executable evicted from the page cache; not RSS or `docker stats`. That is why the API and the MCP server run as one process (`src/services.ts`). Polled collections answer 304 (`polled` in `src/server/http.ts`).

## Railway

- IaC in `.railway/railway.ts` (its own mini-project; checked with `bun run lint:iac`, with the `Dockerfile` and `scripts/*.sh`, after `bun install --cwd .railway` and `mise install`). No `railway.json`/`railway.toml`.
- One service, `web`: `/app/pad-services`, the API on Railway's `PORT` and the MCP server over HTTP for hosted MCP clients on `PAD_MCP_PORT` (7778, its own domain). The MCP half calls the API over loopback.
- The 1 GB volume at `/data` is the whole database: one replica only. Backups go to the `storage` bucket every 6 hours (`docs/backups.md`); `PAD_BACKUP_*` are `ref(storage, …)`. `PAD_TOKEN`, `PAD_MCP_URL` and `PAD_OAUTH_SECRET` use `preserve()` and never go in the repo. `PAD_OAUTH_REDIRECTS` is unset there (Claude's callbacks); setting it, to let in another MCP client, replaces that list.
- Pushing `main` deploys. **Never push `main`.**
- `railway config plan` changes nothing; `railway config apply` changes the live project: show the user the plan and get their confirmation first.
