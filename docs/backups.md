# Backups

The data has to survive a bad deploy, a wrong delete and a lost volume. On Railway the volume is the whole database and its own backups need the Pro plan, so the server backs itself up to a bucket: Railway's storage bucket `storage` (`.infra/alchemy.run.ts`), under `backups/`. The rest of that bucket is not the backups' (`images/` is kept for the notes' images).

Code: `src/server/backups.ts`. Tests: `test/server/backups.test.ts`.

## What a backup is

The export archive, the same file `GET /api/export?deleted=true` and `pad export --deleted` write ([export-format.md](export-format.md)): every note with its whole history, the saved views and the pins, and Recently deleted with when each item was deleted, gzipped. A restore puts those back in the trash with their dates, so they keep the rest of their 30 days. Not the SQLite file, by decision: the archive is the one contract every deployment reads, so a backup restores into any of them with `pad import`, and still restores after the server moves to another database. Like an export it leaves out share links (a link is a secret; share again after a restore).

Each is `backups/pad-<user_id>-<when, UTC>.json.gz`, e.g. `backups/pad-owner-2026-12-01T03-00-00-000Z.json.gz`. The user id isolates each person's archive and enables early erasure when an account leaves; the time in the name orders and prunes them per user on any S3 server. Legacy root-level files (`backups/pad-<when>.json.gz`) are kept off the HTTP API and remain accessible only from the bucket itself.

## When, and for how long

- **Every 6 hours**, by the server itself: at start when the newest backup is 6 hours old or more (or there is none), then 6 hours after the newest. Timed from the bucket, not from the start, so redeploys neither skip a backup nor pile them up. Nobody has to act.
- **Kept**: every backup for 7 days, the newest of each day for 60 days, and the newest of each month for 13 months (`prunable`). The newest backup is never deleted, whatever its age. Railway's buckets have no lifecycle rules, so the server prunes after each backup.
- So anything deleted, even after it has left the 30-day trash, is in a daily backup for two months and a monthly one for a year. Something deleted permanently stays in backups until they expire.
- A failure (the bucket down, a bad key) is logged as `backup failed` and tried again 15 minutes later; the server goes on serving either way.

- `GET /api/backups` (`backups:read:self`) lists only the signed-in user's own backups, newest first, with the rule (`{ enabled, every_hours, keep, backups: [{ name, taken_at, bytes }] }`). `GET /api/backups/<name>` (`backups:read:self`) downloads one of your own backups; another user's or a legacy root backup answers `404 backupNotFound`.
- `POST /api/backups` (`backups:write:all`, admin-only) triggers an immediate snapshot of every account and prunes expired files, returning only aggregate totals (`{ taken_at, count, bytes, pruned }`) — never other users' filenames, ids, or archives. A single-flight lock and 60-second cooldown guard against repeated triggers (`429 tooManyRequests`).
- `pad backups` lists your backups; `pad backups run` triggers a server backup. In the PWA, **Account & access › Data & backups** (`/account/backups`) combines **Export & import** with your backup list, downloads, and (for admins) **Back up now**. No API endpoint deletes backups; only the retention rule and account removal do.

## Configuration

Without `PAD_BACKUP_BUCKET` there are no backups (`enabled: false`). With it, the rest is required, so a half-set bucket stops startup instead of failing every 6 hours.

| Var                            | Default   |                                                                         |
| ------------------------------ | --------- | ----------------------------------------------------------------------- |
| `PAD_BACKUP_BUCKET`            | –         | the bucket's S3 name (Railway's `BUCKET`, not its display name)         |
| `PAD_BACKUP_ENDPOINT`          | –         | the S3 endpoint, e.g. `https://t3.storageapi.dev`                       |
| `PAD_BACKUP_ACCESS_KEY_ID`     | –         |                                                                         |
| `PAD_BACKUP_SECRET_ACCESS_KEY` | –         | redacted in logs                                                        |
| `PAD_BACKUP_REGION`            | `auto`    |                                                                         |
| `PAD_BACKUP_URL_STYLE`         | `virtual` | `virtual`: the bucket in the host name (Railway); `path` (MinIO, older) |

On Railway each variable is wired directly from the `storage` bucket's Alchemy resource outputs in `.infra/alchemy.run.ts`, so no key is ever copied by hand. Self-hosted, any S3 server works.

## Restore

A restore is an import into a fresh deployment. Into the live one it would only add what is missing (an import skips ids that exist), which is also how to bring back a few deleted notes without touching the rest.

1. **Pick a backup.** With the server up:

   ```sh
   pad backups | head -5   # newest first, with the `pad login`; `PAD_URL` and `PAD_TOKEN` override it
   # the download needs both of these set:
   curl -sf -H "Authorization: Bearer $PAD_TOKEN" -o backup.json.gz https://<domain>/api/backups/<name>
   ```

   With the server down (a lost volume), from the bucket itself, with the keys in its Credentials tab on Railway:

   ```sh
   export AWS_ACCESS_KEY_ID=<ACCESS_KEY_ID> AWS_SECRET_ACCESS_KEY=<SECRET_ACCESS_KEY>
   aws s3 ls s3://<BUCKET>/backups/ --endpoint-url https://t3.storageapi.dev
   aws s3 cp s3://<BUCKET>/backups/<name> backup.json.gz --endpoint-url https://t3.storageapi.dev
   ```

2. **Start an empty server** (a throwaway one to check the backup first, or the new home of the data):

   ```sh
   PAD_DB=$(mktemp -d)/pad.db PAD_PORT=7790 bun src/server.ts
   ```

   On Railway after a lost volume: a new, empty volume at `/data` is that server; the deploy creates the database on it.

3. **Import it**, then check the counts against the backup's:

   ```sh
   gunzip -c backup.json.gz | PAD_URL=http://127.0.0.1:7790 pad import
   gunzip -c backup.json.gz | jq '{notes: (.notes | length), views: (.views | length), pins: (.pins | length)}'
   PAD_URL=http://127.0.0.1:7790 pad export - | jq '{notes: (.notes | length), views: (.views | length), pins: (.pins | length)}'
   ```

   (Sign in via `pad login` or pass a scoped personal access token via `PAD_TOKEN`.) Notes come back with their ids, history, dates, authors and pages; views and pins with them.
