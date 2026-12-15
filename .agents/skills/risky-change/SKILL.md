---
name: risky-change
description: Backup, revert plan and manual merge for my-scratchpad changes that could lose data or break the deploy. Use when a change adds a migration, writes a new shape of stored data, deletes/purges/rewrites what a person made, touches the export/import archive, the token check, share links or OAuth, or the Dockerfile, .railway/, scripts/start.sh, src/config/, src/services.ts or backups.
---

# Risky change

The detail is in `docs/risky-changes.md`. Update it in the same change when something here moves.

- **Migrations only add**: tables, indexes, columns with defaults, copies. Never drop, delete rows or rewrite in place; never edit a shipped one. If the change needs that, stop and ask.
- **Deletes go through the trash** (`deleted_at`); the export and import change with what is stored, tested by export → import → compare.
- **Production is read only.** No hand edits to the database, volume or Railway; `railway config apply` only after the user has seen `railway config plan`.

- **Behavior changes count too**: a bare tag gaining a meaning, a list hiding notes, a search matching differently, with no schema change. They are breaking (`feat!:`), name who is affected in `## Risk`, and give the one idempotent command that moves existing data to the new form (tried on a throwaway server), instead of a migration; the old form keeps working for one release where cheap.

Before the pull request:

1. **Fresh export** of production, trash included, kept outside the repository and never committed: `PAD_URL=<api> PAD_TOKEN=<token> pad export --deleted pad-<date>-before-<issue>.json` (ask the user for the URL and token if `pad status` doesn't point at production). Note the newest scheduled backup (`GET /api/backups`).
2. **Rehearse**: import it into a throwaway server on the branch (`PAD_DB=$(mktemp -d)/pad.db PAD_PORT=7790 bun src/server.ts`, then `PAD_URL=http://127.0.0.1:7790 pad import <file>`); notes, history, views and pins survive. Production data never goes into tests, fixtures, screenshots or the PR.
3. **`## Risk`** in the PR: what could go wrong; the export's time and the backup's name; the revert (`git revert` of the squash; a migration stays applied, so the old code must run on the new schema); the restore steps (`docs/backups.md`).

**No auto-merge**: ask the user to review and merge. After the merge: `/api/health` is 200 with `version` the merged commit, no new `ERROR` in `railway logs --json`, counts match the export; otherwise a revert PR at once, then restore if data was lost.
