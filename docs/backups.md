# Backups

The data has to survive a bad deploy, a wrong delete and a lost volume. On Railway the volume is the whole database and its own backups need the Pro plan, so the server backs itself up to its bucket ([storage.md](storage.md)), under `backups/`. Without a bucket there are no backups (`enabled: false`).

Code: `src/modules/data/server/backups.ts`. Tests: `test/modules/data/server/backups.test.ts`.

## What a backup is

The export archive, the same file `GET /api/export?deleted=true` and `pad export --deleted` write ([export-format.md](../contracts/export-format.md)): every note with its whole history, the saved views, the pins, the activity log, what each file is, and the trash with when each item was deleted, gzipped. A restore puts those back in the trash with their dates, so they keep the rest of their 30 days. Not the SQLite file, by decision: the archive is the one contract every deployment reads, so a backup restores into any of them with `pad import`, and still restores after the server moves to another database. Like an export, it leaves out accounts (`users`), passwords, roles, invites, sessions, personal access tokens, OAuth grants/codes, per-user trusted OAuth redirect URIs, and share links (secrets and credentials stay out of backups; recreate accounts, reconnect clients, and share again after a restore).

Each is `backups/pad-<user_id>-<when, UTC>.json.gz`, e.g. `backups/pad-owner-2026-12-01T03-00-00-000Z.json.gz`. The user id isolates each person's archive and enables early erasure when an account leaves; the time in the name orders and prunes them per user on any S3 server.

**Files are listed, not copied.** A backup holds each file's name and id ([export-format.md](../contracts/export-format.md)); its bytes stay once in their bucket, by default the same one ([storage.md](storage.md#files)). So a lost volume or database costs no file, and a lost bucket costs what is in it. Every backup there is can bring back every file it lists, since a file's bytes stay for as long as one that lists it.

## When, and for how long

- **Every 6 hours for each account**, by the server itself: at start when its newest backup is 6 hours old or more (or there is none), then 6 hours after the newest. Timed from the bucket, not from the start, so redeploys neither skip a backup nor pile them up. Nobody has to act.
- **Kept**: every backup for 7 days, the newest of each day for 60 days, and the newest of each month for 13 months (`prunable`). Each user group's newest backup is never deleted, whatever its age, until account removal drains it (`backup_deletions`; restoring the account cancels what is still queued) or the bucket object is removed. Railway's buckets only expose simple day-based expiration lifecycle rules, so the server prunes after each backup to apply tiered per-user retention.
- So anything deleted, even after it has left the 30-day trash, is in a daily backup for two months and a monthly one for a year. Something deleted permanently stays in backups until they expire.
- A failure (the bucket down, a bad key, an account that can't be read) is logged as `backup failed` and tried again 15 minutes later, for the accounts that got none; the others keep theirs, and the server goes on serving either way.

- `GET /api/backups` (`backups:read:self`) lists only the signed-in user's own backups, newest first, with the rule (`{ enabled, every_hours, keep, backups: [{ name, taken_at, bytes }] }`). `GET /api/backups/<name>` (`backups:read:self`) downloads one of your own backups; another user's backup or an unrecognized key answers `404 backupNotFound`.
- `POST /api/backups` (`backups:write:all`, admin-only) triggers an immediate snapshot of every account and prunes expired files, returning only aggregate totals (`{ taken_at, count, bytes, pruned }`) — never other users' filenames, ids, or archives. A single-flight lock and 60-second cooldown guard against repeated triggers (`429 tooManyRequests`).
- `pad backups` lists your backups; `pad backups run` triggers a server backup. In the PWA, **Account & access › Data & backups** (`/account/backups`) combines **Export & import** with your backup list, downloads, and (for admins) **Back up now**. No API endpoint deletes backups; only the retention rule and account removal do.

## Restore

The steps are the user's documentation: `src/modules/docs/server/manual/en/backups.md`, for one account, a copy of the database, and a whole server from its bucket. A restore is an import (`POST /api/import`), so:

- **It goes to the signed-in account** and skips the note ids that account has. Never import someone's archive into another account.
- **Two accounts may share a note id** on a rebuilt server: the later one's is replaced, with its `[[id]]` links (`src/modules/data/storage/transfer.ts`), so neither overwrites the other.
- **Files come back** where the bucket has them under the account's id. Elsewhere each is listed as failed and the notes import without it.
- **An invited account has a new id** after a rebuild. Its next backups are under that one, and the group of the old id keeps its newest until someone removes it.

To check a restore, compare what the backup holds with what the account exports after it. A rebuilt account also has the starter notes:

```sh
count='{notes: (.notes | length), deleted: ([.notes[] | select(.deleted_at != null)] | length), views: (.views | length), pins: (.pins | length), files: ((.files // []) | length), activity: ((.activity // []) | length)}'
gunzip -c backup.json.gz | jq "$count"
pad export --deleted - | jq "$count"
```
