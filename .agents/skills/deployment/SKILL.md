---
name: deployment
description: Configuration, environment variables, builds, and Railway IaC for my-scratchpad. Use when touching src/config/, .railway/railway.ts, package.json start/build scripts, Dockerfile, /data volume, PAD_TOKEN, backups, or anything about deploying or pad login.
---

# Deployment

Deploy, runtime config, and backup changes are risky — **load `risky-change` first.** Reference: `docs/deployment.md`, `docs/backups.md`.

## Rules

- **Config (`src/config/`)**: read env vars only there via Effect `Config` (`Config.option` for optionals, `Redacted` for secrets, `PAD_TOKEN` required off loopback). On any change, update `test/config.test.ts`, `.env.example`, and the table in `docs/deployment.md`.
- **Prebuilt single process**: `Dockerfile` and `scripts/start.sh` compile `dist/pad-server` and `dist/pad-services` (`src/services.ts` serves API + remote MCP on one `PORT`). Never bundle HTML/Tailwind inside the running server.
- **Railway memory & shutdown**: measure cgroup `memory.current` (not RSS); keep weak `ETag`/`304` on polled reads; SIGINT/SIGTERM exit `0`.

## Railway IaC (`.railway/railway.ts`)

- Keep its isolated `package.json`/`bun.lock`; do not add `railway.json` or `railway.toml`.
- Keep 1 service (`web`), **1 replica** (1 GB volume at `/data` with explicit region), `PAD_TOKEN` and `PAD_OAUTH_REDIRECTS` under `preserve()`, `PAD_BACKUP_*` referencing `storage` via `ref(storage, …)`.
- Verify with `bun install --cwd .railway && bun run lint:iac`.
- Run `railway config plan` and get explicit user confirmation before `railway config apply`. Never push `main`.
