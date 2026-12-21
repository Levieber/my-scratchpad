---
name: risky-change
description: Backup, rehearsal, revert plan and manual merge for my-scratchpad changes that could lose data or break the deploy. Use BEFORE starting work when a change adds a migration, writes a new shape of stored data, deletes/purges/rewrites user data, touches export/import, token check, share links, OAuth, behavior reading existing data, Dockerfile, .infra/, scripts/start.sh, src/config/, src/services.ts, or backups.
---

# Risky change

Changes that could lose notes, leak data across accounts, lock accounts out, or take the deploy down follow `ship-change` plus these rules, and are always merged manually by the maintainer. Apply these rules **before** writing code and **before** opening the PR. Always reason about **all accounts** (admins, members, agents, apps, and visitors), never only the operator's own. Backup and restore steps for both single-account and all-account recovery live in [docs/backups.md](../../../docs/backups.md).

## What counts as a risky change

- Any SQLite migration (`src/server/storage/migrations.ts`) or code writing a new shape of stored data.
- Code that deletes, purges, imports, or merges what a person made.
- Account isolation and lifecycle: `owner_id` scoping, roles, invites, user removal, `backup_deletions`, per-user ETags/caches, or per-user backups.
- Export/import archive (`src/shared/archive.ts`, [docs/export-format.md](../../../docs/export-format.md)), which is also the backup format.
- Access control: token check, share links, OAuth sign-in (`src/server/oauth.ts`, `src/server/storage/oauth.ts`) and the remote MCP server's token check (`src/mcp/resource.ts`).
- **Behavior changes reading existing data**: a tag/name/value gaining or changing meaning (`#space`, `#record`, `status:`), lists hiding notes, or search/sort matching differently with no schema change. (Migration rules don't apply; the Behavior changes section below does.)
- Deploy & runtime: `Dockerfile`, `.infra/`, `scripts/start.sh`, `src/config/`, `src/services.ts`, `src/server/backups.ts`, or background jobs writing notes.

## Hard rules

- **Migrations only add.** Create tables/indexes, add columns with defaults, copy data to new places (a rename is an added column plus a copy, leaving the old one in place). **Never** drop a table/column, delete rows, rewrite data in place, or edit/rename/reorder a shipped migration. Verify migration defaults and queries work for every existing account, not only the seeded `owner` row. If the change can only be done by removing/rewriting data, **stop and ask the user**.
- **Account isolation.** Queries, exports, imports, backups, ETags/caches, share links, and deletes must stay scoped to `owner_id`. No endpoint, background job, or admin token may read, leak, merge, or overwrite another account's data unless explicitly designed for aggregate metadata (such as `POST /api/backups` totals).
- **Deletes go through the trash** (`deleted_at`); permanent delete only when explicitly required by the issue.
- **Export/import parity.** Any change to stored data updates export and import together, verified by export → import → compare tests across multiple accounts. Archives stay per-account and omit accounts, credentials, and share links.
- **Production is read-only.** Never edit the live DB, volume, or Railway/Cloudflare settings by hand, and never download or inspect other accounts' backups or notes from production to rehearse. Run `bun --cwd .infra run deploy` only after the maintainer has reviewed `bun --cwd .infra run plan`.

## Extra rules for behavior changes (no schema migration)

- Mark the PR title breaking (`feat!:`) and state in `## Risk` who is affected across **all** accounts (admins, members, agents, apps, visitors) and what they will notice.
- Give a single, **idempotent** CLI command (`pad ls … --json | … | pad set …`) in the PR, release notes, and docs to move existing user data to the new form — tested on a throwaway server first. Note that the command updates only the signed-in account, so every affected account must run it (or provide a migration path that covers every account).
- Keep the old form working for one release where cheap (code reads both), then retire it in a later PR.
- Surface hidden/moved notes in the UI (a chip, count, or banner), not only in docs.

## Pre-PR steps (mandatory before opening the PR)

1. **Back up all accounts** (never assume your own export covers the instance):
   - Trigger a fresh server snapshot of every active account with an admin credential (`backups:write:all`):

     ```sh
     pad backups run
     ```

     Record the aggregate result (`taken_at`, `count`, `bytes`, `pruned`) and confirm `count` matches the active account count (**Account & access › Members** or `GET /api/users` with `users:read:all`). Without a backup bucket (self-hosted), take a consistent SQLite copy of `pad.db` (with `-wal`, or after stopping the server) so every account is covered.

   - Also take a fresh export of **your own account** outside the repository — **never commit it**:

     ```sh
     pad export --deleted /tmp/pad-<date>-before-<issue>.json
     ```

     _(This uses `pad login` and covers **only the signed-in account**, never other users. When `pad status` doesn't show production, ask the user for the URL and a personal access token, and set `PAD_URL` and `PAD_TOKEN` on these commands.)_

   - Verify your own note count matches production (`jq '[.notes[] | select(.deleted_at == null)] | length'` vs `pad ls --records --count`).
   - Record your newest scheduled backup name: the first line of `pad backups` (never download other accounts' backups from the bucket).

2. **Rehearse the branch with multiple accounts** on a throwaway server:

   ```sh
   PAD_DB=$(mktemp -d)/pad.db PAD_PORT=7790 bun src/server.ts
   PAD_URL=http://127.0.0.1:7790 pad import /tmp/pad-<date>-before-<issue>.json
   ```

   - Create at least one additional synthetic account (invite + accept) on the throwaway server with its own notes, history, views, pins, trash, activity, and a note id colliding with the admin account's export.
   - Verify notes, history, views, pins, trash, and activity survive for **every** account, re-exporting matches input with no server errors, and no account (including an admin token) can read, modify, leak, or overwrite another account's data.
   - **Never** put production data into tests, fixtures, screenshots, or the PR.

3. **Include `## Risk` in the PR description** covering:
   - **What could go wrong** and which accounts, roles, or clients would notice.
   - **Backup**: `pad backups run` aggregate result (`taken_at`, `count`, `bytes`, `pruned`) + active account count, plus operator export timestamp and newest own backup name.
   - **Rehearsal**: result of the throwaway multi-account import/export and isolation check.
   - **Revert**: what `git revert` of the squashed commit undoes and what stays (a migration stays applied, so confirm prior code still runs on the new schema for all accounts, or state what else reverting needs).
   - **Restore**: pointer to [docs/backups.md](../../../docs/backups.md) covering both single-account and all-account restore using the backups above.

4. **Do NOT enable auto-merge.** Ask the maintainer to review and merge manually.

## When an agent's narrow grant gets `403`

A coding agent's own sign-in (`~/.config/scratchpad/agents/<name>.json`, [docs/agents.md](../../../docs/agents.md#each-agents-own-sign-in)) lacks `export:read:self`, `backups:read:self`, `backups:write:all`, and `users:read:all`, so `pad export --deleted`, `pad backups`, `pad backups run`, and `GET /api/users` answer `403 forbidden` from it. Run those with the operator's own `pad` (bare `pad`, which uses `pad login`) in the operator's shell, or ask the user to; don't widen the agent's grant for it, and never copy the operator's token.

## After merge

1. Confirm `GET /api/health` returns `200` with `version` matching the merged commit.
2. Check production logs for new errors: `railway logs --json | jq -c 'select(.level == "ERROR")'`.
3. Confirm your own account's note, view, and pin counts match the pre-merge export, **and** run `pad backups run` (confirming `count` still matches active accounts) so every account snapshots cleanly with no errors.
4. If any check fails, open a revert PR immediately, then restore affected accounts (or all accounts) from backup if data was lost.
