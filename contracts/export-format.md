# The export archive

- **The promise:** a file exported today still imports years from now, into any deployment.
- **Who relies on it:** everyone with an export or a backup, and any program that reads one.
- **Held by:** `test/modules/data/server/transfer.test.ts`, with the files in `test/fixtures/`, and `test/modules/data/server/export-example.test.ts`, with the example below.

The archive is how a user takes their notes out of one deployment and into another (self-hosted to cloud, or back), and it is their backup. A file written today must still import years from now, into any deployment. So it has a written format and a version, and it is not "whatever `pad ls --json` prints".

`GET /api/export` writes it, `POST /api/import` reads it, and the server's scheduled backups are copies of it ([storage.md](../docs/storage.md#backups)). `pad export` / `pad import` and **Account & access › Data & backups** use those two. Code: `src/modules/data/domain/archive.ts` (the shape and `parseArchive`, pure), `src/modules/data/storage/transfer.ts` (both ends on SQLite), `src/modules/data/server/transfer.ts` (HTTP).

An account's first steps (which notes are its starter ones) stay out: they belong to the account, not to its notes. The starter notes themselves are notes like any other, so they are in it.

## Version 2 (current)

One JSON object:

```json
{
  "format": "pad-export",
  "version": 2,
  "exported_at": "2026-10-04T12:00:00.000Z",
  "source": {
    "app_version": "0.1.0"
  },
  "notes": [
    {
      "id": "example-note-0001",
      "title": "Trip",
      "body": "- [ ] Book the train\n\n[Plan.pdf](/api/files/example-file-0001)",
      "tags": ["travel"],
      "parent_id": null,
      "kind": "note",
      "author": "claude",
      "client": "mcp",
      "caller": "claude-code",
      "model": "claude-opus-5-5",
      "created_at": "2026-10-01T09:00:00.000Z",
      "updated_at": "2026-10-01T09:00:00.000Z",
      "revisions": [
        {
          "title": "Trip",
          "body": "- [ ] Book the train\n\n[Plan.pdf](/api/files/example-file-0001)",
          "tags": ["travel"],
          "kind": "note",
          "author": "claude",
          "client": "mcp",
          "caller": "claude-code",
          "model": "claude-opus-5-5",
          "updated_at": "2026-10-01T09:00:00.000Z",
          "added": 3,
          "removed": 0
        }
      ]
    }
  ],
  "views": [
    {
      "id": "example-view-0001",
      "name": "Trips",
      "query": "#travel",
      "layout": "table",
      "options": {
        "sort": {
          "by": "title"
        }
      },
      "created_at": "2026-10-02T09:00:00.000Z"
    }
  ],
  "pins": [
    {
      "note_id": "example-note-0001",
      "pinned_at": "2026-10-03T09:00:00.000Z"
    }
  ],
  "files": [
    {
      "id": "example-file-0001",
      "name": "Plan.pdf",
      "type": "application/pdf",
      "bytes": 48213,
      "sha256": "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08",
      "created_at": "2026-10-01T08:59:00.000Z"
    }
  ],
  "activity": [
    {
      "created_at": "2026-10-01T09:00:00.000Z",
      "author": "claude",
      "client": "mcp",
      "caller": "claude-code",
      "model": "claude-opus-5-5",
      "action": "note.create",
      "target": "example-note-0001",
      "detail": {
        "revision_index": 0
      },
      "reviewed_at": null
    }
  ]
}
```

- **Notes** carry everything a note has but `progress`, which is derived from the body on every read. Timestamps are what `toISOString()` writes; an importer reads any date and stores it that way.
- **`kind`** is kept only for archive compatibility: a reference is a note tagged `reference`, and notes have no separate kind. Exports emit `kind` derived from the tag (`reference` when present, else `note`) so readers expecting the field still import references correctly; importers map `kind: "reference"` to the tag (adding it if missing) and otherwise ignore it.
- **Revisions** are the note's history, **oldest first**. They are not given the database's own ids or the note's id: those mean nothing in another database, and the order of the list is the order of the history. `added` and `removed` (lines) may be left out; the importer counts them again. When the last one isn't the note as it is, as after an edit of the file by hand, the importer adds one that is.
- **Authors** are display strings (`human`, `claude`), never accounts. An import keeps whatever the archive says, and writes as the sender where it says nothing, so an import can attribute a note to anyone. Identity is deliberately not part of the archive.
- **`client`, `caller` and `model`** say where a note, a revision and an activity entry were written from ([http.md](../docs/http.md#who-and-where-from)), null when that isn't known. Added to version 2 without a new version: an older reader leaves them out, and one that knows them reads an archive without them as null. Only a note that names no author at all takes the sender's, with the sender's author.
- **Pages**: a note's `parent_id` is the note it is under, by its id in the same archive (null or left out: at the top). Added to version 2 without a new version: an older reader leaves it out and imports every note at the top. A reader that knows it sets parents once every note is in, so a page may come after what is under it; a parent that isn't in the database, or would make a loop, fails alone (`parent of <id>`) and the note stays at the top. An export narrowed to some notes writes `parent_id: null` for a page it leaves out, so it imports clean. `subpages` is counted on each read, so it is never written.
- **Views** carry how they are shown: `layout` (null or left out: each device's own choice) and its `options` (see `src/modules/views/domain/layouts.ts`), added to version 2 without a new version, since an older reader just leaves them out. A layout the importing server doesn't know is kept, as clients show it as the list; an option it can't read is left out alone.
- **Pins** are in the order they were pinned, and only on notes the archive has.
- **Files** say what each file of the notes is, oldest first, never what is in it: its bytes are at `GET /api/files/{id}`, and a note names it by that address. Added to version 2 without a new version: an older reader leaves them out. An export narrowed to some notes lists the files those mention, in their text or in the history it holds. `sha256` is of the bytes as they were uploaded, before an image is converted. An importer needs only `id`, `name` and `sha256`: it takes the type from the name and the size from what it finds. It brings back a file whose bytes the server still has **for the importing account** (`src/modules/files/server/restore.ts`) and lists every other in `failed`; the notes import either way, and importing again brings what has arrived since.
- **Activity** is an optional list in version 2 (older readers skip it), **oldest first**, written on whole exports with history and left out on filtered subsets or `history=false`. Like revisions, entries omit database ids: `detail.revision_index` names the target note's revision by 0-based position in its `revisions` list, and an unshare's `detail.via` is the id of the note whose link had brought it in, and share entries never carry tokens. Importing an archive that carries `activity` puts those entries back (skipping entries already present); importing an archive without `activity` records `note.import` (and view/pin writes) for what it creates. An entry dated in the future keeps that date, as it is part of what tells an entry already present: it lists above newer writes until the date comes, and those are logged at the time they are made.
- **The trash** is left out unless asked for: `GET /api/export?deleted=true`, `pad export --deleted`, or "Include the trash" in **Account & access › Data & backups**; backups always include it ([storage.md](../docs/storage.md#backups)). Each trashed note and view carries `deleted_at`, and every note carries its stored `parent_id` so items under a trashed page stay grouped. Importers restore trashed items into the trash with their 30-day window counted from `deleted_at` (readers ignoring `deleted_at` import them as live notes). Without `deleted_at` (or null) an item is live and the field is omitted.
- **Share links** are never in an archive: a link is a secret, and an archive is a backup that may be restored on another server, so a restored scratchpad starts with no note shared. Share again after an import to make new links.
- **`hook_selections`**, in older archives, is skipped like any unknown field; nothing writes it. `test/fixtures/export-v2.json` keeps one, so this stays tested.
- `GET /api/export?history=false` leaves `revisions` out. With the list's filters (`q`, `author`, `client`, `caller`, `model` and `tag`) it holds only the notes they match and the pins on those: views are the user's own setup, not part of a subset, so they are `[]`.

## With its files: a `.tar`

`pad export <name>.tar`, and **Export** in the PWA when the notes have files, save a tar: `pad-export.json`, the archive above, and `files/<id>.<ending>`, the bytes of each file it lists. Any system's `tar` opens it, and one packed again by hand still imports. The client puts it together from `GET /api/export` and `GET /api/files/{id}`, and takes it apart (`src/modules/data/domain/archive-files.ts`, `tar.ts`): the API itself speaks only JSON, so the server never holds a whole scratchpad's files at once.

- **Exporting**, a file the server can't read is left out and named; the rest is saved.
- **Importing** sends each file the account doesn't have under its own id, a large one in parts ([storage.md](../docs/storage.md#sending-in-parts)), then the archive to `POST /api/import`. A file sent this way is dated when it was sent. One the server refuses (too large, no room, a type it doesn't take) is in `failed` with that reason, and the notes import. A tar cut short is refused before anything is sent.
- **A connection that fails** is tried again a few times, over about 15 seconds. When it doesn't come back the client says how many files were moved: an import run again goes on from there, and an export saves nothing until it is whole.
- `pad` needs a sign-in that may read and write files (`files:read:self`, `files:write:self`); one approved without them is refused naming the scope, and `pad login` again gives them.
- **Gzipped,** as the server's backups are (`.json.gz`), either file imports as it is: the client unpacks it too.
- The import's limit is for the JSON alone, unpacked; each file has the server's limit for one file.

## Version 1

A bare JSON array of notes (the same objects as `GET /api/notes`) with no history, views, or pins. Importers still read it: each note's history starts at its current content, with its own author and dates.

## Reading rules

These are what keep old files working, so they are tested against committed fixtures (`test/fixtures/export-v1.json`, `export-v2.json`) on every run. Do not edit a fixture to make a test pass: a reader that stops reading one has broken the contract.

- **A newer version is refused, whole, before anything is written**: `422 unsupportedFormat`, naming the newest version the server reads. Reading it might misread what a later version changed.
- **Signed-in sessions** are never in an archive: they are credentials, not notes. A database restored from one has no browser signed in.
- **Fields a reader doesn't know are left out, never fatal**, in the archive and in each item, so a newer deployment's extra data doesn't stop an older one from importing the rest.
- **A bad item fails alone.** It is listed in `failed` (`{ item, message }`, e.g. `note 3`, plus `error`, a stable code, `rule` and `params` naming what `message` says, `part`, and the item's `position` or note `id`) and the rest import. An archive that isn't one at all (`format` missing or wrong, notes not a list) is `400 invalidImport`.
- **Only a note's content is required**: a body or a title. What an archive leaves out of a note is filled in (a new id, the sender as author, the time of the import as its dates).
- **An id that already exists is skipped** and left exactly as it is, so importing a file twice changes nothing. An id another account on the server holds is replaced by one of the importer's own, and so is every mention of it in the file: links, `in:` in a search, `into` and `from` in a component, and the `into:` tag. A note in the trash exists: restore it rather than import it. A view whose name exists is skipped the same way. Pins apply only to notes this import created. Pins past the limit are reported in `failed`, not fatal.
- **Each note is one transaction**, with its revisions inserted as they are (no folding of saves close together, which live edits get). The full-text index follows through the table's triggers.

## Limits

The most bytes one import may send is the operator's choice: `PAD_MAX_IMPORT_BYTES` (64 MiB by default). Over it the answer is `413 payloadTooLarge`. `GET /api/import` returns `{ formats, max_bytes }`, so a client can check before it uploads, and tell a server that imports at all from one that doesn't (an older one answers 404).

Import is synchronous and answers `{ created, skipped, failed, views, pins, activity, files }` (`files` only when the archive lists some). If importing ever has to run in the background, that is a new resource beside this one, not a change to it.

Export is always offered: leaving a deployment must stay possible.

## Changing the format

Add fields freely (readers ignore what they don't know). Change the `version` only when an older reader would misread the file, and keep reading every older version. Update `src/modules/data/domain/archive.ts`, this document and the OpenAPI schema together, and add a fixture for the new version.
