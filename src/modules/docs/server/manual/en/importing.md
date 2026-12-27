---
title: Bringing in your data
summary: Turn data from any app, file or service into notes, and bring in more later without repeating any.
---

To move notes between two servers of this app, use <<ui:settings.exportAll>> on one and <<ui:settings.import>> on the other, in <<ui:accountNav.backups>>. When your notes have files, the export is a `.tar` that holds them too. A backup you downloaded there is brought back with <<ui:settings.import>> as well.

Data from anywhere else, such as a spreadsheet or your bank, first becomes a file of notes. The advanced part says how to write one, and an agent can do it for you. Then choose <<ui:settings.import>> and pick the file.

<!-- advanced -->

1. **Map each record to a note.** What names it is the `title`, longer text the `body`, and every value you may search or add up a tag `name:value`.
2. **Give each a stable id**, made from the record's own: `bank-2026-12-05-0042`. It takes 8 to 64 letters, digits, `-` or `_`. A note whose id is already here is skipped, so importing the same file twice, or a newer one that overlaps, adds only what is missing.
3. **Write them as a JSON list.** `parent_id` puts a note under a page, by the page's id. `created_at` keeps its original date:

```json
[
  {
    "id": "bank-2026-12-05-0042",
    "title": "Market",
    "body": "",
    "tags": ["entry", "date:2026-12-05", "amount:brl-42.50", "account:checking"],
    "created_at": "2026-12-05T12:00:00.000Z"
  }
]
```

4. **Try a few first.** Import a file with three records and look at them, then import the rest.
5. **Import it** with `pad import notes.json`, or `POST /api/import`. The answer says how many were added, how many were already here, and what was refused and why.

An agent whose sign-in can't import creates the notes one by one with the same ids: a repeated `id` is refused, so trying again is safe.

Skipped means left as it is: importing a record again doesn't update its note.
