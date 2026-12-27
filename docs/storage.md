# Storage

SQLite holds everything but bytes: the notes, and what each file is. Bytes are in an S3 bucket, so the database stays small enough to back up whole every few hours. Backups and files share one unless files are given their own. On Railway it is the storage bucket `storage` (`.infra/alchemy.run.ts`); self-hosted, any S3 server works (setting one up: `src/modules/docs/server/manual/en/files-and-backups-bucket.md`).

| Under                                  | What                                              | Who deletes there                      |
| -------------------------------------- | ------------------------------------------------- | -------------------------------------- |
| `backups/pad-<user_id>-<when>.json.gz` | Each account's backups ([backups.md](backups.md)) | `src/modules/data/server/backups.ts`   |
| `uploads/<user_id>/<id>/<part>`        | Parts of files on their way                       | `src/modules/files/server/clean-up.ts` |
| `files/<user_id>/<id>`                 | The files of each account's notes                 | `src/modules/files/server/clean-up.ts` |

None of them ever lists or deletes outside its own prefix. The bucket has no expiry rule of its own: one knows only an object's age, and would delete old files still in use.

**One server to a bucket.** Another one, a rehearsal or a copy for testing included, would take this one's files for strays and delete them, and prune its backups. So each bucket has the id of its server at `server-id` (`src/shared/server/bucket-owner.ts`):

- **The server's id** is in `server-id.<database's name>`, beside the database and not in it, so a copy of the database is another server. A copy of the whole folder isn't, unless that file is left out.
- **At start**, before the database opens: a bucket with no mark is taken, and one with another server's stops the server. A bucket that doesn't answer stops nothing.
- **Before a write or a delete**, the mark is read again when 5 minutes have gone by, so a server whose bucket was taken over stops changing it. If the bucket can't say whose it is, the change fails and is tried again like any other.
- **`PAD_REPLACES_SERVER=<id>`** takes the bucket over from that server and no other. Left set, it does nothing more.

## Configuration

Without `PAD_BACKUP_BUCKET` there are no backups. With it, the rest is required, so a half-set bucket stops startup instead of failing at the first backup.

| Var                            | Default   |                                                                                     |
| ------------------------------ | --------- | ----------------------------------------------------------------------------------- |
| `PAD_BACKUP_BUCKET`            | –         | the bucket's S3 name (Railway's `BUCKET`, not its display name)                     |
| `PAD_BACKUP_ENDPOINT`          | –         | the S3 endpoint, e.g. `https://t3.storageapi.dev`                                   |
| `PAD_BACKUP_ACCESS_KEY_ID`     | –         |                                                                                     |
| `PAD_BACKUP_SECRET_ACCESS_KEY` | –         | redacted in logs                                                                    |
| `PAD_BACKUP_REGION`            | `auto`    |                                                                                     |
| `PAD_BACKUP_URL_STYLE`         | `virtual` | `virtual`: the bucket in the host name (Railway); `path` (most self-hosted servers) |

**A bucket for files alone** (another provider, or keys that can't reach the backups): set `PAD_FILE_BUCKET` and the same settings under `PAD_FILE_`. It borrows none of the backups' settings, so a key is never sent to the wrong provider. Unset, files go in the backups' bucket; with neither, none can be uploaded. With files but no backups, no backup holds back a file whose time is up.

On a server that already has files, copy everything under `files/` to the new bucket before changing the setting, or they don't open. The old copies stay until you remove them.

On Railway each variable is wired directly from the `storage` bucket's Alchemy resource outputs in `.infra/alchemy.run.ts`, so no key is ever copied by hand. The limits on files are in [deployment.md](deployment.md).

## Files

A file belongs to one account, and is read only through the API, which asks who may. Its row says what it is (`src/modules/files/storage/files.ts`) and is written before its bytes: until they arrive, no read shows the file. What may be uploaded is `FILE_TYPES` in `src/modules/files/domain/files.ts`; the HTTP side is in [http.md](http.md).

**Images are converted in a process of their own.** What an upload holds is anyone's, so `src/modules/files/server/images/` decodes it outside the server, one at a time, with none of its environment: a crash or a stall ends that process alone. A compiled server runs itself again for it (`convert-image`). `Bun.Image` does the pixels, since a native module such as `sharp` doesn't load in an executable; it reads only a GIF's first frame, so animations are taken apart and put together by our own code, and one WebP can't show exactly stays a GIF.

**HEIC is left to the browser.** Its compression, HEVC, is patented, and the patents' licences count online services, so neither the server nor the PWA has a decoder. Where the browser opens one, as Safari does with the system's, the PWA sends it as JPEG (`src/modules/files/ui/helpers/heic.ts`); elsewhere it says what to do instead.

### Sending in parts

A file can be sent whole (`POST /api/files`) or in parts of `PART_BYTES` (`src/modules/files/domain/files.ts`), which a cut connection costs only one of (`src/modules/files/server/upload-routes.ts`):

1. `POST /api/files/uploads` takes the id, the room and the sha256 of the whole, and answers which parts are missing. Asked again after a cut, it says where to go on.
2. `PUT …/parts/{part}` sends one, in any order.
3. `POST …/complete` puts them together, checks the sha256, and from there does as for a file sent whole. Until it has, no read shows the file.

Every step may be repeated, so a client that got no answer asks again (`src/modules/files/domain/send.ts`): after 1, 2, 4 and 8 seconds, and with twice the time for each new try, from 30 seconds to 2 minutes, so a slow connection gets through and a dead one is noticed. The parts wait in the bucket, where a deploy doesn't lose them. An upload nobody has sent a part of for a day is given up.

The protocol is this server's own, because the alternatives cost more than they give while only its own clients upload:

- **S3's multipart upload** is between a program and the bucket, and the connection that fails is the one between a person's device and the server. Sending straight to the bucket would skip the server, which checks the space and the file and converts images. Its parts are also at least 5 MB, all but the last, so a cut would cost more.
- **[tus](https://tus.io/protocols/resumable-upload)** and the IETF's **[Resumable Uploads for HTTP](https://datatracker.ietf.org/doc/draft-ietf-httpbis-resumable-upload/)**, a draft, go on from a byte position. They would let other people's upload libraries work here, but the bucket would still need the pieces kept apart.

An app of someone else's that uploads, or the draft becoming a standard, is a reason to add one of them as another way in, over the same checks, storage and clean-up.

### Unused files

A file is used while a note, a note in the trash or a saved version of either mentions its address. One author's quick edits make one saved version, so a file added and taken out again within one is in none. Every hour:

1. **30 days** after the last mention is gone, a file is hidden: it doesn't open, isn't listed or exported, and takes no room. A note that mentions it again, the same file sent again, or an import of a backup that lists it brings it back.
2. **13 months** later its bytes are deleted, and only once none of the account's backups is from before it was hidden. An export kept elsewhere can outlive them: the `.tar` holds its files itself ([export-format.md](../contracts/export-format.md#with-its-files-a-tar)).

`GET /api/files` says which notes use each file and when an unused one is hidden, and lists the hidden ones still in the bucket under `removed`. What nothing uses goes by itself; `DELETE /api/files/{id}` is for what mustn't wait, such as something private added by mistake:

- **Its bytes are deleted at once, whatever backup lists it.** Restoring that backup then says the file is missing.
- **It is refused while a note outside the trash mentions the file** (`fileInUse`), so no note is left with a hole by accident. A trashed note or an older version doesn't prevent it.
- **Its id is refused until the next clean-up**, which is what forgets the row: freed sooner, a clean-up already under way could delete the bytes of a new file with that id. Bytes the bucket failed to delete go then too.
- **A browser that opened it may keep a copy** for as long as its cache does; the one that deletes it drops its own.

### Accounts

An account erased for good loses its files at once, and a removed one that can still be restored keeps them.

### Strays: files the database doesn't know

An upload cut off half way can leave one, and after a lost database every file is one until its backup is imported. A stray is deleted **30 days** after the server first sees it, unless a backup of its account lists it; an import or an upload that gives it its row back ends the wait. So a restore can come late and still find its files.

After a rebuild an invited account has a new id. The files under the old one stay for as long as its newest backup does, which is until someone removes it ([backups.md](backups.md#restore)). With the backups gone, the files go too.
