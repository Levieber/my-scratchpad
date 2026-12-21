---
name: risky-change
description: Backup, rehearsal, revert plan and manual merge for my-scratchpad changes that could lose data or break the deploy. Use BEFORE starting work when a change adds a migration, writes a new shape of stored data, deletes/purges/rewrites user data, touches export/import, token check, share links, OAuth, behavior reading existing data, Dockerfile, .infra/, scripts/start.sh, src/config/, src/services.ts, or backups.
---

# Risky change

Changes that could lose notes, lock the owner out, or take the deploy down follow `ship-change` plus these rules, and are always merged manually by the maintainer. Apply these rules **before** writing code and **before** opening the PR. Backup restore steps live in [docs/backups.md](../../../docs/backups.md).

## What counts as a risky change

- Any SQLite migration (`src/server/storage/migrations.ts`) or code writing a new shape of stored data.
- Code that deletes, purges, imports, or merges what a person made.
- Export/import archive (`src/shared/archive.ts`, [docs/export-format.md](../../../docs/export-format.md)), which is also the backup format.
- Access control: token check, share links, OAuth sign-in (`src/server/oauth.ts`, `src/server/storage/oauth.ts`) and the remote MCP server's token check (`src/mcp/resource.ts`).
- **Behavior changes reading existing data**: a tag/name/value gaining or changing meaning (`#space`, `#record`, `status:`), lists hiding notes, or search/sort matching differently with no schema change. (Migration rules don't apply; the Behavior changes section below does.)
- Deploy & runtime: `Dockerfile`, `.infra/`, `scripts/start.sh`, `src/config/`, `src/services.ts`, `src/server/backups.ts`, or background jobs writing notes.

## Hard rules

- **Migrations only add.** Create tables/indexes, add columns with defaults, copy data to new places (a rename is an added column plus a copy, leaving the old one in place). **Never** drop a table/column, delete rows, rewrite data in place, or edit/rename/reorder a shipped migration. If the change can only be done by removing/rewriting data, **stop and ask the user**.
- **Deletes go through the trash** (`deleted_at`); permanent delete only when explicitly required by the issue.
- **Export/import parity.** Any change to stored data updates export and import together, verified by export → import → compare tests.
- **Production is read-only.** Never edit the live DB, volume, or Railway/Cloudflare settings by hand. Run `bun --cwd .infra run deploy` only after the maintainer has reviewed `bun --cwd .infra run plan`.

## Extra rules for behavior changes (no schema migration)

- Mark the PR title breaking (`feat!:`) and state in `## Risk` who is affected and what they will notice.
- Give a single, **idempotent** CLI command (`pad ls … --json | … | pad set …`) in the PR, release notes, and docs to move existing user data to the new form — tested on a throwaway server first.
- Keep the old form working for one release where cheap (code reads both), then retire it in a later PR.
- Surface hidden/moved notes in the UI (a chip, count, or banner), not only in docs.

## Pre-PR steps (mandatory before opening the PR)

1. **Take a fresh export of production (trash included)** outside the repository — **never commit it**:

   ```sh
   pad export --deleted /tmp/pad-<date>-before-<issue>.json
   ```

   _(This uses the `pad login`: when `pad status` shows production, don't ask for a token. When it doesn't, ask the user for the URL and a personal access token, and set `PAD_URL` and `PAD_TOKEN` on this and the next commands.)_
   - Verify note count matches production (`jq '[.notes[] | select(.deleted_at == null)] | length'` vs `pad ls --records --count`).
   - Record the newest scheduled backup name: the first line of `pad backups` (never download it).

2. **Rehearse the branch against that export** on a throwaway server:

   ```sh
   PAD_DB=$(mktemp -d)/pad.db PAD_PORT=7790 bun src/server.ts
   PAD_URL=http://127.0.0.1:7790 pad import /tmp/pad-<date>-before-<issue>.json
   ```

   - Verify notes, history, views, and pins survive, and re-exporting matches the input with no server errors.
   - **Never** put production data into tests, fixtures, screenshots, or the PR.

3. **Include `## Risk` in the PR description** covering:
   - **What could go wrong** and who would notice.
   - **Backup**: timestamp of fresh export + newest scheduled backup name.
   - **Rehearsal**: result of throwaway import/export check.
   - **Revert**: what `git revert` of the squashed commit undoes and what stays (a migration stays applied, so confirm prior code still runs on the new schema, or state what else reverting needs).
   - **Restore**: pointer to [docs/backups.md](../../../docs/backups.md) using the export/backup above.

4. **Do NOT enable auto-merge.** Ask the maintainer to review and merge manually.

## When an agent's narrow grant gets `403`

A coding agent's own sign-in (`~/.config/scratchpad/agents/<name>.json`, [docs/agents.md](../../../docs/agents.md#each-agents-own-sign-in)) lacks `export:read:self` and `backups:read:all`, so the rehearsal's `pad export --deleted` and `pad backups` answer `403 forbidden` from it. Run those two with the operator's own `pad` (bare `pad`, which uses `pad login`) in the operator's shell, or ask the user to; don't widen the agent's grant for it, and never copy the operator's token.

## After merge

1. Confirm `GET /api/health` returns `200` with `version` matching the merged commit.
2. Check production logs for new errors: `railway logs --json | jq -c 'select(.level == "ERROR")'`.
3. Confirm production note, view, and pin counts match the pre-merge export.
4. If any check fails, open a revert PR immediately, then restore from backup if data was lost.
