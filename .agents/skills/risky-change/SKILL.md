---
name: risky-change
description: Backup, revert plan and manual merge for my-scratchpad changes that could lose data or break the deploy. Use when a change adds a migration, writes a new shape of stored data, deletes/purges/rewrites what a person made, touches the export/import archive, the token check, share links or OAuth, or the Dockerfile, .railway/, scripts/start.sh, src/config/, src/services.ts or backups.
---

# Risky change

Follow `docs/risky-changes.md` before the work, not after: what counts, the rules, behavior changes, the fresh export and rehearsal, the `## Risk` section, and the manual merge. If the change needs more than the rules allow, stop and ask.
