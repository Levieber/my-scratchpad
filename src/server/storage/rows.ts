// How a row of SQLite becomes the API's shapes.
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { progress } from "@/shared/checklist";
import { FullRevision, Kind, type Note } from "@/shared/domain";

// Tags are a JSON array in one column; the rest of a row is already the API's shape.
const StoredTags = Schema.fromJsonString(Schema.mutable(Schema.Array(Schema.String)));
const NoteRow = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  body: Schema.String,
  tags: StoredTags,
  kind: Kind,
  author: Schema.String,
  created_at: Schema.String,
  updated_at: Schema.String,
  parent_id: Schema.NullOr(Schema.String),
  subpages: Schema.Number,
});
const RevisionRow = Schema.Struct({ ...FullRevision.fields, tags: StoredTags });

/**
 * A note's columns from `notes n`, with what is derived from other rows. A page in the trash isn't
 * one: what is under it reads as at the top, and its subpages count only what isn't in the trash.
 * The stored parent stays, so restoring the page puts them back under it.
 */
export const NOTE_COLUMNS = `n.id, n.title, n.body, n.tags, n.kind, n.author, n.created_at, n.updated_at,
  CASE WHEN EXISTS (SELECT 1 FROM notes p WHERE p.id = n.parent_id AND p.deleted_at IS NULL)
    THEN n.parent_id END AS parent_id,
  (SELECT COUNT(*) FROM notes c WHERE c.parent_id = n.id AND c.deleted_at IS NULL) AS subpages`;

/** The condition a note (`n`) meets while it isn't in the trash. */
export const ALIVE = "n.deleted_at IS NULL";

// A row that doesn't decode means the database is corrupt, not that the caller erred.
export const decodeNote = (row: unknown): Effect.Effect<Note> =>
  Schema.decodeUnknownEffect(NoteRow)(row).pipe(
    Effect.map((r) => ({ ...r, progress: progress(r.body) })),
    Effect.orDie,
  );
export const decodeRevision = (row: unknown): Effect.Effect<FullRevision> =>
  Schema.decodeUnknownEffect(RevisionRow)(row).pipe(Effect.orDie);
