# Storage

SQLite holds everything but bytes: the notes, and what each file is. Bytes are in one S3 bucket, so the database stays small enough to back up whole every few hours. On Railway it is the storage bucket `storage` (`.infra/alchemy.run.ts`); self-hosted, any S3 server works.

| Under                                  | What                                              | Who deletes there                      |
| -------------------------------------- | ------------------------------------------------- | -------------------------------------- |
| `backups/pad-<user_id>-<when>.json.gz` | Each account's backups ([backups.md](backups.md)) | `src/modules/data/server/backups.ts`   |
| `files/<user_id>/<id>`                 | The files of each account's notes                 | `src/modules/files/server/clean-up.ts` |

Neither ever lists or deletes outside its own prefix. The bucket has no expiry rule of its own: one knows only an object's age, and would delete old files still in use.

## Configuration

Without `PAD_BACKUP_BUCKET` there are no backups, and no files can be uploaded. With it, the rest is required, so a half-set bucket stops startup instead of failing at the first backup.

| Var                            | Default   |                                                                         |
| ------------------------------ | --------- | ----------------------------------------------------------------------- |
| `PAD_BACKUP_BUCKET`            | –         | the bucket's S3 name (Railway's `BUCKET`, not its display name)         |
| `PAD_BACKUP_ENDPOINT`          | –         | the S3 endpoint, e.g. `https://t3.storageapi.dev`                       |
| `PAD_BACKUP_ACCESS_KEY_ID`     | –         |                                                                         |
| `PAD_BACKUP_SECRET_ACCESS_KEY` | –         | redacted in logs                                                        |
| `PAD_BACKUP_REGION`            | `auto`    |                                                                         |
| `PAD_BACKUP_URL_STYLE`         | `virtual` | `virtual`: the bucket in the host name (Railway); `path` (MinIO, older) |

On Railway each variable is wired directly from the `storage` bucket's Alchemy resource outputs in `.infra/alchemy.run.ts`, so no key is ever copied by hand. The limits on files are in [deployment.md](deployment.md).

## Files

A file belongs to one account, and is read only through the API, which asks who may. Its row says what it is (`src/modules/files/storage/files.ts`) and is written before its bytes: until they arrive, no read shows the file. What may be uploaded is `FILE_TYPES` in `src/modules/files/domain/files.ts`; the HTTP side is in [http.md](http.md).

**Images are converted in a process of their own.** What an upload holds is anyone's, so `src/modules/files/server/images/` decodes it outside the server, one at a time, with none of its environment: a crash or a stall ends that process alone. A compiled server runs itself again for it (`convert-image`). `Bun.Image` does the pixels, since a native module such as `sharp` doesn't load in an executable; it reads only a GIF's first frame, so animations are taken apart and put together by our own code, and one WebP can't show exactly stays a GIF.

### Unused files

A file is used while a note, a note in the trash or a saved version of either mentions its address. One author's quick edits make one saved version, so a file added and taken out again within one is in none. Every hour:

1. **30 days** after the last mention is gone, a file is hidden: it doesn't open, isn't listed or exported, and takes no room. A note that mentions it again, the same file sent again, or an import of a backup that lists it brings it back.
2. **13 months** later its bytes are deleted, and only once none of the account's backups is from before it was hidden. An export kept elsewhere can outlive them: the `.tar` holds its files itself ([export-format.md](export-format.md#with-its-files-a-tar)).

An upload that never ended gives its room back after a day.

### Accounts

An account erased for good loses its files at once, and a removed one that can still be restored keeps them.

### Files the database doesn't know

Only files the database marked are ever deleted. An object it doesn't know stays, because after a lost database that is every file until its backup is imported. Now and then an upload cut off half way leaves one too.
