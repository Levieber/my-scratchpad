# Backups

The data has to survive a bad deploy, a wrong delete and a lost volume. On Railway the volume is the whole database and its own backups need the Pro plan, so the server backs itself up to a bucket: Railway's storage bucket `storage` (`.railway/railway.ts`), under `backups/`. The rest of that bucket is not the backups' (`images/` is kept for the notes' images).

Code: `src/server/backups.ts`. Tests: `test/server/backups.test.ts`.

## What a backup is

The export archive, the same file `GET /api/export?deleted=true` and `pad export --deleted` write ([export-format.md](export-format.md)): every note with its whole history, the saved views and the pins, and Recently deleted with when each item was deleted, gzipped. A restore puts those back in the trash with their dates, so they keep the rest of their 30 days. Not the SQLite file, by decision: the archive is the one contract every deployment reads, so a backup restores into any of them with `pad import`, and still restores after the server moves to another database. Like an export it leaves out share links (a link is a secret; share again after a restore).

Each is `backups/pad-<when, UTC>.json.gz`, e.g. `backups/pad-2026-12-01T03-00-00-000Z.json.gz`. The time is in the name, so the listing alone orders and prunes them, on any S3 server.

## When, and for how long

- **Every 6 hours**, by the server itself: at start when the newest backup is 6 hours old or more (or there is none), then 6 hours after the newest. Timed from the bucket, not from the start, so redeploys neither skip a backup nor pile them up. Nobody has to act.
- **Kept**: every backup for 7 days, the newest of each day for 60 days, and the newest of each month for 13 months (`prunable`). The newest backup is never deleted, whatever its age. Railway's buckets have no lifecycle rules, so the server prunes after each backup.
- So anything deleted, even after it has left the 30-day trash, is in a daily backup for two months and a monthly one for a year. Something deleted permanently stays in backups until they expire.
- A failure (the bucket down, a bad key) is logged as `backup failed` and tried again 15 minutes later; the server goes on serving either way.

`GET /api/backups` lists them, newest first, with the rule (`{ enabled, every_hours, keep, backups: [{ name, taken_at, bytes }] }`); `GET /api/backups/<name>` downloads one. Both need the token. Neither takes nor deletes a backup: only the schedule and the rule do.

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

On Railway each is a reference to the bucket's own variable (`ref(storage, "BUCKET")` and so on in `.railway/railway.ts`), so no key is ever copied by hand. Self-hosted, any S3 server works.

## Restore

A restore is an import into a fresh deployment. Into the live one it would only add what is missing (an import skips ids that exist), which is also how to bring back a few deleted notes without touching the rest.

1. **Pick a backup.** With the server up:

   ```sh
   curl -s -H "Authorization: Bearer $PAD_TOKEN" https://<domain>/api/backups | jq '.backups[:5]'
   curl -s -H "Authorization: Bearer $PAD_TOKEN" -o backup.json.gz https://<domain>/api/backups/<name>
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

   (`PAD_TOKEN` too, when the server has one.) Notes come back with their ids, history, dates, authors and pages; views and pins with them.

### Restores done

| Date       | Backup                                 | Into                                                    | Result                                                                                                                                            |
| ---------- | -------------------------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-01 | `pad-2026-12-01T13-31-35-164Z.json.gz` | a server from source on an empty database (steps above) | 35 notes, 247 revisions, 5 pins, 30 under pages; the export after the import is identical to the backup in notes, history, views and pins (`cmp`) |
