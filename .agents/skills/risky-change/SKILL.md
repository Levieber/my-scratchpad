---
name: risky-change
description: Backup, multi-account rehearsal, revert plan, and manual merge for changes risking data loss, cross-account leaks, or deploy breakage (migrations, deletes, export/import, auth, shares, OAuth, existing-data reads, Dockerfile, .infra/, start.sh, config, services, backups).
---

# Risky change

Applies on top of [ship-change](../ship-change/SKILL.md) **before** coding and opening the PR; maintainer always merges manually. Always reason about **all accounts** (admins, members, agents, apps, visitors). Recovery steps: `src/modules/docs/server/manual/en/backups.md`.

## Scope

- SQLite migrations (`src/app/storage/migrations.ts`) or new stored-data shapes.
- Deletes, purges, imports, or merges of user data.
- Account isolation/lifecycle: `owner_id`, roles, invites, user removal, `backup_deletions`, per-user ETags/caches/backups.
- Export/import archive (`src/modules/data/domain/archive.ts`, [contracts/export-format.md](../../../contracts/export-format.md)) — also the backup format.
- Access: token check, share links, OAuth (`src/modules/access/server/oauth.ts`, `src/modules/access/storage/oauth.ts`), remote MCP (`src/mcp/resource.ts`).
- **Behavior changes reading existing data** (`#space`, `#record`, `status:`, list hiding, search/sort — no schema change).
- Deploy/runtime: `Dockerfile`, `.infra/`, `scripts/start.sh`, `src/config/`, `src/services.ts`, `src/modules/data/server/backups.ts`, background jobs writing notes.

## Hard rules

- **Additive migrations only:** create tables/indexes, add defaulted columns, copy data (rename = add + copy, keep old). Never drop, delete, rewrite in place, or edit/rename/reorder shipped migrations. Verify defaults/queries for every existing account, not just `owner`. Stop and ask if removal/rewrite is required.
- **Account isolation:** scope queries, exports, imports, backups, ETags/caches, shares, and deletes to `owner_id`. No cross-account reads/leaks/merges/writes (even admin), except deliberate aggregate metadata (e.g. `POST /api/backups` totals).
- **Deletes:** trash (`deleted_at`); permanent delete only if explicitly required.
- **Export/import parity:** update both together, verified by multi-account export → import → compare tests. Per-account archives omit accounts, credentials, and share links.
- **Production is read-only:** never hand-edit live DB/volume/Railway/Cloudflare settings or download/inspect other accounts' prod backups/notes. Run `bun --cwd .infra run deploy` only after maintainer reviews `plan`.

## Behavior changes (no schema migration)

- Title with `feat!:`; state all affected accounts/roles/clients in `## Risk`.
- Provide one idempotent CLI command (`pad ls … --json | … | pad set …`) in PR, release notes, and docs (tested on throwaway server); note it updates only the signed-in account.
- Keep old form working one release where cheap; surface hidden/moved notes in UI (chip/count/banner).

## Pre-PR steps (mandatory)

1. **Back up all accounts:**
   - Server snapshot (admin `backups:write:all`): `pad backups run` — record `taken_at`, `count`, `bytes`, `pruned` and confirm `count` matches active accounts (**Account & access › Members** or `GET /api/users` with `users:read:all`). Self-hosted without bucket: consistent SQLite copy of `pad.db` (with `-wal` or stopped).
   - Own export outside repo (never commit): `pad export --deleted /tmp/pad-<date>-before-<issue>.json` (signed-in account only; set `PAD_URL`/`PAD_TOKEN` if `pad status` isn't prod). Check `jq '[.notes[] | select(.deleted_at == null)] | length'` vs `pad ls --records --count`; record first line of `pad backups` (never download others' backups).
2. **Rehearse multi-account** on throwaway server (never put prod data in tests/fixtures/screenshots/PR), with a bucket of its own or none: never production's `PAD_BACKUP_*`/`PAD_FILE_*`, nor `PAD_REPLACES_SERVER`, which would take its bucket:
   `PAD_DB=$(mktemp -d)/pad.db PAD_PORT=7790 bun src/server.ts` and `PAD_URL=http://127.0.0.1:7790 pad import /tmp/pad-<date>-before-<issue>.json`.
   Add a synthetic invited account with its own notes, history, views, pins, trash, activity, and a colliding note id. Confirm everything survives for every account, re-export matches with no server errors, and no account (even admin) leaks/writes another's data.
3. **`## Risk` in PR:** what could go wrong & who notices; backup aggregate + operator export/newest backup name; multi-account rehearsal result; revert plan (what `git revert` undoes/keeps — confirm prior code runs on applied migrations for all accounts); restore pointer to `src/modules/docs/server/manual/en/backups.md`.
4. **Auto-merge OFF** — maintainer reviews and merges manually.

## Agent `403` on backup/export commands

Agent sign-ins (`~/.config/scratchpad/agents/<name>.json`, [docs/agents.md](../../../docs/agents.md#each-agents-own-sign-in)) lack `export:read:self`, `backups:read:self`, `backups:write:all`, and `users:read:all` (`403 forbidden`). Run them with bare operator `pad` (`pad login`) in the operator's shell or ask the user; never widen the agent's grant or copy the operator's token.

## After merge

1. `GET /api/health` → `200` matching merged commit `version`.
2. `railway logs --json | jq -c 'select(.level == "error")'` → no new errors.
3. Own note/view/pin counts match pre-merge export + `pad backups run` (`count` matches active accounts).
4. On any failure: open revert PR immediately, then restore affected/all accounts from backup if data was lost.
