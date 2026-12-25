---
name: deployment
description: Config, env vars, builds, and unified Alchemy IaC (Railway + Cloudflare). Use when touching src/config/, .infra/alchemy.run.ts, start/build scripts, Dockerfile, /data volume, PAD_SETUP_TOKEN, backups, deploy, or pad login.
---

# Deployment

Deploy, runtime config, and backup changes are risky — load [risky-change](../risky-change/SKILL.md) first. Refs: `docs/deployment.md`, `docs/backups.md`, `docs/storage.md`.

- **Config (`src/config/`):** read env vars only there via Effect `Config` (`Config.option`, `Redacted`). Auth is always required; optional `PAD_SETUP_TOKEN` overrides the boot setup token. Changes update `test/config.test.ts`, `.env.example`, and `docs/deployment.md`.
- **Single process:** `Dockerfile` + `scripts/start.sh` compile `dist/pad-server` and `dist/pad-services` (`src/services.ts` serves API + remote MCP on one `PORT`). Never bundle HTML/Tailwind into the server.
- **Railway:** measure cgroup `memory.current` (not RSS); keep weak `ETag`/`304` on polled reads; `SIGINT`/`SIGTERM` exit `0`.
- **IaC (`.infra/alchemy.run.ts`):** keep isolated `package.json`/`bun.lock`/`bunfig.toml`/`tsconfig.json`; no `railway.json`/`railway.toml`. Keep 1 Railway service (`web`, `publicDomain: false`), `RemovalPolicy.protect()` on `Project`, `/data` volume (or `SCRATCHPAD_RAILWAY_VOLUME_ID` read-only lookup), and `storage` bucket (`PAD_BACKUP_*` per-user archives for all accounts — `docs/backups.md`). Declare `PAD_OAUTH_REDIRECTS`/`PAD_SETUP_TOKEN` only when set in shell. Verify: `bun install --cwd .infra && bun run lint:iac`. Confirm `bun --cwd .infra run plan` with user before `deploy` (rehearse `--adopt` on a throwaway project). Never push `main`.
