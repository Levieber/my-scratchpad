// How a row of SQLite becomes the API's shapes.
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { noteProgress } from "@/modules/notes/domain/checklist";
import { withStoredKind } from "@/modules/notes/domain/reference";
import { SPACE_TAG } from "@/modules/notes/domain/spaces";
import { FullRevision, type Note } from "@/shared/domain/domain";

// Tags are a JSON array in one column; the rest of a row is already the API's shape.
export const StoredTags = Schema.fromJsonString(Schema.mutable(Schema.Array(Schema.String)));
const NoteRow = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  body: Schema.String,
  tags: StoredTags,
  author: Schema.String,
  client: Schema.NullOr(Schema.String),
  caller: Schema.NullOr(Schema.String),
  model: Schema.NullOr(Schema.String),
  created_at: Schema.String,
  updated_at: Schema.String,
  parent_id: Schema.NullOr(Schema.String),
  subpages: Schema.Number,
  space_id: Schema.NullOr(Schema.String),
});
// A revision from before kinds were retired says `reference` in its kind column, not its tags.
// The column is still written on every write (kindOf), notes' and revisions', in step with the
// tags, so code from before kinds were retired still reads the right kind after a revert.
const RevisionRow = Schema.Struct({
  ...FullRevision.fields,
  tags: StoredTags,
  kind: Schema.String,
});

/**
 * A note's (`n`) Space (shared/domain/domain.ts Note.space_id): up from it through live pages, as its
 * `parent_id` reads them, to the nearest tagged `kind:space`. Deep enough for any tree a person makes;
 * the bound only stops a loop an old database might hold.
 */
export const SPACE_OF = `(WITH RECURSIVE up(id, parent_id, depth) AS (
    SELECT n.id, n.parent_id, 0
    UNION ALL SELECT p.id, p.parent_id, up.depth + 1 FROM notes p JOIN up ON p.id = up.parent_id
      WHERE p.owner_id = n.owner_id AND p.deleted_at IS NULL AND up.depth < 64)
  SELECT up.id FROM up JOIN notes s ON s.id = up.id
  WHERE s.owner_id = n.owner_id AND EXISTS (SELECT 1 FROM json_each(s.tags) WHERE value = '${SPACE_TAG}')
  ORDER BY up.depth LIMIT 1)`;

/**
 * A note's columns from `notes n`, with what is derived from other rows. A page in the trash isn't
 * one: what is under it reads as at the top, and its subpages count only what isn't in the trash.
 * The stored parent stays, so restoring the page puts them back under it.
 */
export const NOTE_COLUMNS = `n.id, n.title, n.body, n.tags, n.author, n.client, n.caller, n.model, n.created_at, n.updated_at,
  CASE WHEN EXISTS (SELECT 1 FROM notes p WHERE p.id = n.parent_id AND p.owner_id = n.owner_id AND p.deleted_at IS NULL)
    THEN n.parent_id END AS parent_id,
  (SELECT COUNT(*) FROM notes c WHERE c.parent_id = n.id AND c.owner_id = n.owner_id AND c.deleted_at IS NULL) AS subpages,
  ${SPACE_OF} AS space_id`;

/** The condition a note (`n`) meets while it isn't in the trash. */
export const ALIVE = "n.deleted_at IS NULL";

// A row that doesn't decode means the database is corrupt, not that the caller erred.
export const decodeNote = (row: unknown): Effect.Effect<Note> =>
  Schema.decodeUnknownEffect(NoteRow)(row).pipe(
    Effect.map((r) => ({ ...r, progress: noteProgress(r) })),
    Effect.orDie,
  );
const TagRevisionRow = Schema.Struct({
  id: Schema.Number,
  tags: StoredTags,
  kind: Schema.String,
  author: Schema.String,
  updated_at: Schema.String,
});

export type TagRevision = Effect.Success<ReturnType<typeof decodeTagRevision>>;

/** A revision's tags and when and by whom it was saved, without its text. */
export const decodeTagRevision = (row: unknown) =>
  Schema.decodeUnknownEffect(TagRevisionRow)(row).pipe(
    Effect.map(({ kind, ...r }) => ({ ...r, tags: withStoredKind(r.tags, kind) })),
    Effect.orDie,
  );

export const decodeRevision = (row: unknown): Effect.Effect<FullRevision> =>
  Schema.decodeUnknownEffect(RevisionRow)(row).pipe(
    Effect.map(({ kind, ...r }) => ({ ...r, tags: withStoredKind(r.tags, kind) })),
    Effect.orDie,
  );
