# Risky changes

Most changes can ship broken and be fixed in the next pull request. These can't: they can lose notes, lock the owner out, or take the deploy down. They follow [implementing.md](implementing.md) plus the rules here, and the maintainer merges them by hand.

## What counts

- **A migration** (`src/server/storage/migrations.ts`), or any code that writes a new shape of stored data.
- **Code that removes or rewrites what a person made**: deletes, the trash and its purge, import, merges.
- **The export archive** (`src/shared/archive.ts`, [export-format.md](export-format.md)), which is also the backups' format.
- **Access**: the token check, share links, the connectors' OAuth (`src/mcp/oauth/`).
- **A change of behavior that reads data already there**: what a tag, a name or a value means (`#space`, `#record`, `status:`), what a list leaves out, how a note is found or ordered. No byte of stored data changes, yet notes can move, vanish from a screen or stop matching a search. Not a format migration, so the rules below about migrations don't apply; the "Behavior changes" section does.
- **The deploy**: `Dockerfile`, `.railway/`, `scripts/start.sh`, `src/config/`, `src/services.ts`, the backups (`src/server/backups.ts`).

## Rules

- **Migrations only add.** Create tables and indexes, add columns with defaults, copy data into new places. Never drop a table or column, delete rows, or rewrite data in place; a rename is an added column plus a copy, the old one left as it is. Never edit, rename or reorder a shipped migration. A change that can only be done by removing data stops and asks.
- **Deletes go through the trash.** Removing something a person made stamps `deleted_at` ("The trash" in [architecture.md](architecture.md)); a permanent delete only where the issue asks for one.
- **The export keeps up.** A change to what is stored changes the export and the import with it, tested by exporting, importing and comparing.
- **Production is read, never written by hand.** No edits to the live database, the volume or Railway's settings. `railway config apply` only after the maintainer has seen `railway config plan`.

## Behavior changes

A change can break what people already have without touching how it is stored: a bare tag starts to mean something, a list starts to hide notes, a search matches differently. Each one:

- **Says it is breaking**: the PR title uses `!` (`feat!:`) and the `## Risk` section names who is affected (anyone with `#space` notes, say) and what they would notice.
- **Gives a command, not a migration.** While there are few users, a migration that rewrites data isn't needed. The PR, its release note and the docs give the one command that moves existing data to the new form, run by the person on their own data (`pad ls … --json | … | pad set …`), tested on a throwaway server first, and idempotent so running it twice is harmless.
- **Keeps the old form working for one release** where that costs little (the code reads both), then retires it in a later PR that says so.
- **Is shown to the person**: a change that hides or moves notes needs somewhere to see why (a chip, a count), not only a docs line.

## Before the pull request

1. **Take a fresh export of production**, trash included, and keep it outside the repository (it holds every note; never commit it):

   ```sh
   PAD_URL=https://<api domain> PAD_TOKEN=<token> pad export --deleted pad-<date>-before-<issue>.json
   ```

   Check it holds what production does (`jq '.notes | length'` against `pad ls --json` on the same server). Also note the newest scheduled backup (`GET /api/backups`).

2. **Test the change against that data**: import the export into a throwaway server running the branch, and check that the notes, history, views and pins survive and that the export after it matches the one before:

   ```sh
   PAD_DB=$(mktemp -d)/pad.db PAD_PORT=7790 bun src/server.ts &
   PAD_URL=http://127.0.0.1:7790 pad import pad-<date>-before-<issue>.json
   ```

   The file stays on the machine: no production data in tests, fixtures, screenshots or the pull request.

3. **Write the revert plan** before anything ships (below).

## The pull request

Everything in [implementing.md](implementing.md), plus a `## Risk` section:

- **What could go wrong**, and who would notice.
- **Backup**: when the fresh export was taken and the newest scheduled backup's name.
- **Revert**: what `git revert` of the squashed commit undoes and what it leaves. A migration stays applied after a revert, so the code before it must still run on the new schema; say that it does (it should, since migrations only add), or what else the revert needs.
- **Restore**, if data is lost anyway: the steps in [backups.md](backups.md), from the export or the backup above.

No auto-merge: ask the maintainer to review and merge it.

## After the merge

- `GET /api/health` answers 200 with `version` the merged commit, and the logs show no new errors: `railway logs --json | jq -c 'select(.level == "ERROR")'`.
- The counts of notes, views and pins match the export taken before.
- If either fails: open the revert pull request at once, then restore if data was lost.
