# Backups

The data has to survive a bad deploy, a wrong delete and a lost volume. On Railway the volume is the whole database and its own backups need the Pro plan, so the server backs itself up to a bucket: Railway's storage bucket `storage` (`.infra/alchemy.run.ts`), under `backups/`. The rest of that bucket is not the backups' (`files/` holds the files of notes, `src/modules/files/`).

Code: `src/modules/data/server/backups.ts`. Tests: `test/modules/data/server/backups.test.ts`.

## What a backup is

The export archive, the same file `GET /api/export?deleted=true` and `pad export --deleted` write ([export-format.md](export-format.md)): every note with its whole history, the saved views, the pins, the activity log, what each file is, and the trash with when each item was deleted, gzipped. A restore puts those back in the trash with their dates, so they keep the rest of their 30 days. Not the SQLite file, by decision: the archive is the one contract every deployment reads, so a backup restores into any of them with `pad import`, and still restores after the server moves to another database. Like an export, it leaves out accounts (`users`), passwords, roles, invites, sessions, personal access tokens, OAuth grants/codes, per-user trusted OAuth redirect URIs, and share links (secrets and credentials stay out of backups; recreate accounts, reconnect clients, and share again after a restore).

Each is `backups/pad-<user_id>-<when, UTC>.json.gz`, e.g. `backups/pad-owner-2026-12-01T03-00-00-000Z.json.gz`. The user id isolates each person's archive and enables early erasure when an account leaves; the time in the name orders and prunes them per user on any S3 server.

**Files are listed, not copied.** A backup holds each file's name and id ([export-format.md](export-format.md)); its bytes stay once in the same bucket, at `files/<user_id>/<id>`. So a lost volume or database costs no file, and a lost bucket costs the files along with the backups.

**Unused files** (`src/modules/files/server/clean-up.ts`, every hour). A file is used while a note, a note in the trash or a saved version of either mentions its address.

1. **30 days** after the last mention is gone it is hidden: it doesn't open, isn't listed or exported, and takes no room. A note that mentions it again, the same file sent again, or an import of a backup that lists it brings it back.
2. **13 months** later its bytes are deleted, and only once none of the account's backups is from before it was hidden. So every backup there is can bring back every file it lists. An export kept elsewhere can outlive them: the `.tar` holds its files itself.

An account erased for good loses its files at once, and a removed one that can still be restored keeps them. Only files the database marked are ever deleted. An object it doesn't know stays, because after a lost database that is every file until its backup is imported; now and then an upload cut off half way leaves one too.

## When, and for how long

- **Every 6 hours for each account**, by the server itself: at start when its newest backup is 6 hours old or more (or there is none), then 6 hours after the newest. Timed from the bucket, not from the start, so redeploys neither skip a backup nor pile them up. Nobody has to act.
- **Kept**: every backup for 7 days, the newest of each day for 60 days, and the newest of each month for 13 months (`prunable`). Each user group's newest backup is never deleted, whatever its age, until account removal drains it (`backup_deletions`; restoring the account cancels what is still queued) or the bucket object is removed. Railway's buckets only expose simple day-based expiration lifecycle rules, so the server prunes after each backup to apply tiered per-user retention.
- So anything deleted, even after it has left the 30-day trash, is in a daily backup for two months and a monthly one for a year. Something deleted permanently stays in backups until they expire, and so do the files only it mentioned.
- A failure (the bucket down, a bad key, an account that can't be read) is logged as `backup failed` and tried again 15 minutes later, for the accounts that got none; the others keep theirs, and the server goes on serving either way.

- `GET /api/backups` (`backups:read:self`) lists only the signed-in user's own backups, newest first, with the rule (`{ enabled, every_hours, keep, backups: [{ name, taken_at, bytes }] }`). `GET /api/backups/<name>` (`backups:read:self`) downloads one of your own backups; another user's backup or an unrecognized key answers `404 backupNotFound`.
- `POST /api/backups` (`backups:write:all`, admin-only) triggers an immediate snapshot of every account and prunes expired files, returning only aggregate totals (`{ taken_at, count, bytes, pruned }`) — never other users' filenames, ids, or archives. A single-flight lock and 60-second cooldown guard against repeated triggers (`429 tooManyRequests`).
- `pad backups` lists your backups; `pad backups run` triggers a server backup. In the PWA, **Account & access › Data & backups** (`/account/backups`) combines **Export & import** with your backup list, downloads, and (for admins) **Back up now**. No API endpoint deletes backups; only the retention rule and account removal do.

## Configuration

Without `PAD_BACKUP_BUCKET` there are no backups (`enabled: false`), and no files can be uploaded. With it, the rest is required, so a half-set bucket stops startup instead of failing every 6 hours.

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

A restore is an import into a fresh deployment. `POST /api/import` always assigns imported data to the **signed-in account** and skips note ids that already belong to that account, which is also how to bring back a few deleted notes without touching the rest.

Because backups are isolated per account (`backups/pad-<user_id>-<when>.json.gz`), choose the flow that matches what was lost:

- **One account** (your own, or restoring a few deleted notes into the live server)
- **All accounts** (a lost volume, corrupted database, or full instance rebuild)

Without a backup bucket (self-hosted), restore every account together by replacing the database file from your SQLite copy (`pad.db` with its `-wal` file, or a stopped-server snapshot), or have each user import their own archive.

### Restore one account

1. **Pick and download your backup** (using your own account's `pad login` or a personal access token holding `backups:read:self`):

   ```sh
   pad backups | head -5   # your own backups, newest first; `PAD_URL` and `PAD_TOKEN` override `pad login`
   curl -sf -H "Authorization: Bearer $PAD_TOKEN" -o backup.json.gz https://<domain>/api/backups/<name>
   ```

2. **Test on a throwaway server** (optional, recommended before touching live data):

   ```sh
   PAD_DB=$(mktemp -d)/pad.db PAD_PORT=7790 bun src/server.ts
   ```

3. **Import into your account** and compare counts against the backup:

   ```sh
   gunzip -c backup.json.gz | PAD_URL=http://127.0.0.1:7790 pad import
   gunzip -c backup.json.gz | jq '{notes: (.notes | length), deleted: ([.notes[] | select(.deleted_at != null)] | length), views: (.views | length), pins: (.pins | length), files: ((.files // []) | length), activity: ((.activity // []) | length)}'
   PAD_URL=http://127.0.0.1:7790 pad export --deleted - | jq '{notes: (.notes | length), deleted: ([.notes[] | select(.deleted_at != null)] | length), views: (.views | length), pins: (.pins | length), files: ((.files // []) | length), activity: ((.activity // []) | length)}'
   ```

   Notes come back with their ids, history, dates, authors, pages, and trash dates; views, pins, and activity come with them. So do files, on a server with the same bucket and the same `<user_id>`; anywhere else each is listed as failed and the notes import without it.

### Restore all accounts

Never import other users' archives into the admin account: every archive must be imported while signed in as its owning account.

1. **List and download one backup per active account from the bucket** using the bucket credentials (in its Credentials tab on Railway):

   ```sh
   export AWS_ACCESS_KEY_ID=<ACCESS_KEY_ID> AWS_SECRET_ACCESS_KEY=<SECRET_ACCESS_KEY>
   aws s3 ls s3://<BUCKET>/backups/ --endpoint-url https://t3.storageapi.dev
   ```

   Group the keys (`pad-<user_id>-<when>.json.gz`) by `<user_id>` and download the chosen snapshot (normally the newest before the incident) for each **active** account into a private directory outside the repo (`mkdir -m 700 /tmp/pad-restore`):

   ```sh
   aws s3 cp s3://<BUCKET>/backups/<name> /tmp/pad-restore/<name> --endpoint-url https://t3.storageapi.dev
   ```

   Skip any `<user_id>` that had already been removed so departed accounts are not resurrected unintentionally.

2. **Start an empty server.** On Railway after a lost volume, attach a new empty volume at `/data` and deploy so the server initializes a fresh database. For a rehearsal, run a throwaway server:

   ```sh
   PAD_DB=$(mktemp -d)/pad.db PAD_PORT=7790 bun src/server.ts
   ```

3. **Recreate accounts before importing** (archives do not contain accounts, passwords, or roles):
   - Claim the initial `admin` account via first-run setup using the one-time setup token logged at boot (or `PAD_SETUP_TOKEN`).
   - For every other `<user_id>`, create an invite (**Account & access › Invites** or `POST /api/invites`) with the appropriate role so each person accepts it and sets their own password. Record which `<user_id>` maps to which recreated account.

4. **Give each recreated account its files.** The first admin keeps the user id `owner`, and so its files. An invited account has a new one, so copy its files there before it imports (the old copies can go once it has):

   ```sh
   aws s3 cp --recursive s3://<BUCKET>/files/<old_user_id>/ s3://<BUCKET>/files/<new_user_id>/ --endpoint-url https://t3.storageapi.dev
   ```

5. **Import each archive into its own account.**
   - Import the initial admin's archive while signed in as that admin (`pad import` or **Account & access › Data & backups**).
   - Hand each other user only their own archive to import while signed in as themselves (or import via an authorized credential belonging strictly to that account).
   - On a fresh database, if two accounts happen to share a note id, the importer deterministically remaps the later account's colliding id and rewrites its internal `[[id]]` links (`src/modules/data/storage/transfer.ts`), so counts survive without overwriting either user's note.

6. **Verify per account and clean up.**
   - For each account, compare the backup's `notes`, `deleted` (`deleted_at != null`), `views`, `pins`, `files`, and `activity` counts against that account's post-restore `pad export --deleted -` (using the `jq` check above), and delete `/tmp/pad-restore` once verified.
   - Notify every user to reconnect clients (`pad login`, `pad agent add`, hosted MCP connectors, personal access tokens), re-add any custom per-user OAuth redirect URIs (**Account & access › Connected apps**), and recreate share links.
   - Trigger a fresh snapshot (`pad backups run`) and confirm `count` matches the active accounts (**Account & access › Members** or `GET /api/users`). Because recreated invited accounts receive new `user_id` values, future scheduled backups write under the new ids while pre-restore `pad-<old_user_id>-...` groups stay in the bucket (each group keeps its newest archive) until you remove them manually.
