// Spaces: non-deleted notes tagged `kind:space`, with recursive descendant counts and activity rollup.
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import type * as SqlClient from "effect/sql/SqlClient";

import { sortSpaces, SPACE_TAG, summarizeSpace } from "@/modules/notes/domain/spaces";
import type { Space } from "@/shared/domain/domain";
import { run } from "@/shared/storage/sql";

import { ALIVE } from "./rows";

const StoredTags = Schema.fromJsonString(Schema.mutable(Schema.Array(Schema.String)));

const SpaceDbRow = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  body: Schema.String,
  tags: StoredTags,
  updated_at: Schema.String,
  pinned: Schema.Number,
  note_count: Schema.Number,
  max_descendant_updated_at: Schema.NullOr(Schema.String),
});

const decodeSpace = (row: unknown): Effect.Effect<Space> =>
  Schema.decodeUnknownEffect(SpaceDbRow)(row).pipe(
    Effect.map((r) => summarizeSpace({ ...r, pinned: r.pinned !== 0 })),
    Effect.orDie,
  );

export const makeSpaces = (sql: SqlClient.SqlClient, userId: string) => ({
  /**
   * Every live `kind:space` note, pinned first then latest activity across the space and its
   * non-deleted descendants at any depth. Traverses only through live notes so children under a
   * trashed intermediate page aren't counted under the space.
   */
  spaces: run(
    Effect.flatMap(
      sql`WITH RECURSIVE
            spaces(id) AS (
              SELECT n.id FROM notes n
              WHERE n.owner_id = ${userId} AND ${sql.literal(ALIVE)}
                AND EXISTS (SELECT 1 FROM json_each(n.tags) WHERE value = ${SPACE_TAG})
            ),
            tree(space_id, note_id, updated_at) AS (
              SELECT c.parent_id, c.id, c.updated_at
              FROM notes c
              JOIN spaces s ON c.parent_id = s.id
              WHERE c.owner_id = ${userId} AND c.deleted_at IS NULL
              UNION
              SELECT t.space_id, c.id, c.updated_at
              FROM notes c
              JOIN tree t ON c.parent_id = t.note_id
              WHERE c.owner_id = ${userId} AND c.deleted_at IS NULL
            ),
            stats(space_id, note_count, max_descendant_updated_at) AS (
              SELECT space_id, COUNT(*), MAX(updated_at)
              FROM tree
              GROUP BY space_id
            )
          SELECT
            n.id,
            n.title,
            n.body,
            n.tags,
            n.updated_at,
            (p.note_id IS NOT NULL) AS pinned,
            COALESCE(st.note_count, 0) AS note_count,
            st.max_descendant_updated_at
          FROM notes n
          JOIN spaces s ON s.id = n.id
          LEFT JOIN pins p ON p.note_id = n.id
          LEFT JOIN stats st ON st.space_id = n.id`,
      (rows) => Effect.map(Effect.forEach(rows, decodeSpace), sortSpaces),
    ),
  ),
});
