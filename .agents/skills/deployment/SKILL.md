---
name: deployment
description: Configuration, environment variables, builds, and unified Alchemy IaC (Railway + Cloudflare) for my-scratchpad. Use when touching src/config/, .infra/alchemy.run.ts, package.json start/build scripts, Dockerfile, /data volume, PAD_SETUP_TOKEN, backups, or anything about deploying or pad login.
---

# Deployment

Deploy, runtime config, and backup changes are risky — **load `risky-change` first.** Reference: `docs/deployment.md`, `docs/backups.md`.

## Rules

- **Config (`src/config/`)**: read env vars only there via Effect `Config` (`Config.option` for optionals, `Redacted` for secrets). Authentication is always required; optional `PAD_SETUP_TOKEN` overrides the one-time first-run setup token logged on boot. On any change, update `test/config.test.ts`, `.env.example`, and the table in `docs/deployment.md`.
- **Prebuilt single process**: `Dockerfile` and `scripts/start.sh` compile `dist/pad-server` and `dist/pad-services` (`src/services.ts` serves API + remote MCP on one `PORT`). Never bundle HTML/Tailwind inside the running server.
- **Railway memory & shutdown**: measure cgroup `memory.current` (not RSS); keep weak `ETag`/`304` on polled reads; SIGINT/SIGTERM exit `0`.

## Unified IaC (`.infra/alchemy.run.ts`)

- Keep its isolated `package.json`/`bun.lock`/`bunfig.toml`/`tsconfig.json`; do not add `railway.json` or `railway.toml`.
- Keep 1 Railway service (`web`, `publicDomain: false`), `RemovalPolicy.protect()` on `Project`, `/data` volume (or `SCRATCHPAD_RAILWAY_VOLUME_ID` read-only lookup), and `storage` bucket; wire `PAD_BACKUP_*` from `storage` outputs (per-user archives covering every active account — see `docs/backups.md`); declare `PAD_OAUTH_REDIRECTS` and `PAD_SETUP_TOKEN` only when set in the shell so dashboard values stay untouched.
- Verify with `bun install --cwd .infra && bun run lint:iac`.
- Run `bun --cwd .infra run plan` and get explicit user confirmation before `bun --cwd .infra run deploy` (rehearse `--adopt` on a throwaway project first). Never push `main`.
