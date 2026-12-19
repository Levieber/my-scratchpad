# The export archive

The archive is how a user takes their notes out of one deployment and into another (self-hosted to cloud, or back), and it is their backup. A file written today must still import years from now, into any deployment. So it has a written format and a version, and it is not "whatever `pad ls --json` prints".

`GET /api/export` writes it, `POST /api/import` reads it, and the server's scheduled backups are copies of it ([backups.md](backups.md)). `pad export` / `pad import` and the PWA's Settings → Data use those two. Code: `src/shared/archive.ts` (the shape and `parseArchive`, pure), `src/server/storage/transfer.ts` (both ends on SQLite), `src/server/transfer.ts` (HTTP).

## Version 2 (current)

One JSON object:

```json
{
  "format": "pad-export",
  "version": 2,
  "exported_at": "2026-10-04T12:00:00.000Z",
  "source": { "app_version": "0.1.0" },
  "notes": [
    {
      "id": "…",
      "title": "…",
      "body": "…",
      "tags": ["…"],
      "kind": "note",
      "author": "human",
      "client": "pwa",
      "caller": null,
      "model": null,
      "created_at": "…",
      "updated_at": "…",
      "revisions": [
        {
          "title": "…",
          "body": "…",
          "tags": [],
          "kind": "note",
          "author": "claude",
          "client": "mcp",
          "caller": "claude-code",
          "model": "claude-opus-5-5",
          "updated_at": "…",
          "added": 1,
          "removed": 0
        }
      ]
    }
  ],
  "views": [
    { "id": "…", "name": "…", "query": "…", "layout": "table", "options": {}, "created_at": "…" }
  ],
  "pins": [{ "note_id": "…", "pinned_at": "…" }],
  "activity": [
    {
      "created_at": "…",
      "author": "claude",
      "client": "mcp",
      "caller": "claude-code",
      "model": "claude-opus-5-5",
      "action": "note.create",
      "target": "…",
      "detail": { "revision_index": 0 },
      "reviewed_at": null
    }
  ]
}
```

- **Notes** carry everything a note has but `progress`, which is derived from the body on every read. Timestamps are what `toISOString()` writes.
- **`kind`** is retired: a reference is a note tagged `reference`, and a note has no kind. Notes and revisions still carry it, written from the tag (`reference` when the tags hold it, else `note`), because an older reader requires it and would import a reference as a plain note without it. A reader takes `kind: "reference"` as the tag (added if missing) and otherwise ignores it, so an archive from before the change imports its references tagged. Neither needed a new version: an older reader still reads every field it knows.
- **Revisions** are the note's history, **oldest first**. They are not given the database's own ids or the note's id: those mean nothing in another database, and the order of the list is the order of the history. `added` and `removed` (lines) may be left out; the importer counts them again.
- **Authors** are display strings (`human`, `claude`), never accounts. An import keeps whatever the archive says, and writes as the sender where it says nothing, so an import can attribute a note to anyone. Identity is deliberately not part of the archive.
- **`client`, `caller` and `model`** say where a note, a revision and an activity entry were written from ([http.md](http.md#who-and-where-from)), null when that isn't known. Added to version 2 without a new version: an older reader leaves them out, and one that knows them reads an archive without them as null. Only a note that names no author at all takes the sender's, with the sender's author.
- **Pages**: a note's `parent_id` is the note it is under, by its id in the same archive (null or left out: at the top). Added to version 2 without a new version: an older reader leaves it out and imports every note at the top. A reader that knows it sets parents once every note is in, so a page may come after what is under it; a parent that isn't in the database, or would make a loop, fails alone (`parent of <id>`) and the note stays at the top. An export narrowed to some notes writes `parent_id: null` for a page it leaves out, so it imports clean. `subpages` is counted on each read, so it is never written.
- **Views** carry how they are shown: `layout` (null or left out: each device's own choice) and its `options` (see `src/shared/layouts.ts`), added to version 2 without a new version, since an older reader just leaves them out. A layout the importing server doesn't know is kept, as clients show it as the list; an option it can't read is left out alone.
- **Pins** are in the order they were pinned, and only on notes the archive has.
- **Activity** is an optional list in version 2 (older readers skip it), **oldest first**, written on whole exports with history and left out on filtered subsets or `history=false`. Like revisions, entries omit database ids: `detail.revision_index` names the target note's revision by 0-based position in its `revisions` list, and an unshare's `detail.via` is the id of the note whose link had brought it in, and share entries never carry tokens. Importing an archive that carries `activity` puts those entries back (skipping entries already present); importing an archive without `activity` records `note.import` (and view/pin writes) for what it creates.
- **The trash** ("Recently deleted") is left out unless asked for: `GET /api/export?deleted=true`, `pad export --deleted`, or "Include recently deleted" in Settings › Data; the backups always ask ([backups.md](backups.md)). Then each note and view in it carries `deleted_at`, when it was deleted, and every note its `parent_id` as stored, so one under a page in the trash goes back under it. Added to version 2 without a new version: an older reader leaves `deleted_at` out and imports those as live notes, which loses nothing. A reader that knows it puts them back in the trash, their 30 days counted from `deleted_at`; a view in the trash keeps its name there, as it did. Without `deleted_at` (or null) an item isn't in the trash, and nothing else in the file changes, so an archive without the trash is byte for byte what it was before the trash existed.
- **Share links** are never in an archive: a link is a secret, and an archive is a backup that may be restored on another server, so a restored scratchpad starts with no note shared. Share again after an import to make new links.
- **`hook_selections`**, in older archives, is skipped like any unknown field; nothing writes it. `test/fixtures/export-v2.json` keeps one, so this stays tested.
- `GET /api/export?history=false` leaves `revisions` out. With the list's filters (`q`, `author`, `client`, `caller`, `model`, `tag`, and the retired `kind`, read as the tag) it holds only the notes they match and the pins on those: views are the user's own setup, not part of a subset, so they are `[]`.

## Version 1

A bare JSON array of notes, as `pad export` wrote it before the archive existed (the same objects as `GET /api/notes`). It has no history, views or pins. It is still read: each note's history starts at what it is, with its own author and dates.

## Reading rules

These are what keep old files working, so they are tested against committed fixtures (`test/fixtures/export-v1.json`, `export-v2.json`) on every run. Do not edit a fixture to make a test pass: a reader that stops reading one has broken the contract.

- **A newer version is refused, whole, before anything is written**: `422 unsupportedFormat`, naming the newest version the server reads. Reading it might misread what a later version changed.
- **Signed-in sessions** are never in an archive: they are credentials, not notes. A database restored from one has no browser signed in.
- **Fields a reader doesn't know are left out, never fatal**, in the archive and in each item, so a newer deployment's extra data doesn't stop an older one from importing the rest.
- **A bad item fails alone.** It is listed in `failed` (`{ item, message }`, e.g. `note 3`, plus `error`, a stable code, `rule` and `params` naming what `message` says, `part`, and the item's `position` or note `id`) and the rest import. An archive that isn't one at all (`format` missing or wrong, notes not a list) is `400 invalidImport`.
- **Only a note's content is required**: a body or a title. What an archive leaves out of a note is filled in (a new id, the sender as author, the time of the import as its dates).
- **An id that already exists is skipped** and left exactly as it is, so importing a file twice changes nothing. A note in the trash exists: restore it rather than import it. A view whose name exists is skipped the same way. Pins apply only to notes this import created. Pins past the limit are reported in `failed`, not fatal.
- **Each note is one transaction**, with its revisions inserted as they are (no folding of saves close together, which live edits get). The full-text index follows through the table's triggers.

## Limits

The most bytes one import may send is the operator's choice: `PAD_MAX_IMPORT_BYTES` (64 MiB by default). Over it the answer is `413 payloadTooLarge`. `GET /api/import` returns `{ formats, max_bytes }`, so a client can check before it uploads, and tell a server that imports at all from one that doesn't (an older one answers 404).

Import is synchronous and answers `{ created, skipped, failed, views, pins }`. If importing ever has to run in the background, that is a new resource beside this one, not a change to it.

Export is always offered: leaving a deployment must stay possible.

## Changing the format

Add fields freely (readers ignore what they don't know). Change the `version` only when an older reader would misread the file, and keep reading every older version. Update `src/shared/archive.ts`, this document and the OpenAPI schema together, and add a fixture for the new version.
