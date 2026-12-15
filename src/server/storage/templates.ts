// Templates: live notes tagged `kind:template`, to make new notes from.
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import type * as SqlClient from "effect/sql/SqlClient";

import { Template } from "@/shared/domain";
import { TEMPLATE_TAG } from "@/shared/templates";

import { TemplateNotFound } from "./errors";
import { ALIVE } from "./rows";
import { run } from "./sql";

const StoredTags = Schema.fromJsonString(Schema.mutable(Schema.Array(Schema.String)));
const TemplateRow = Schema.Struct({ ...Template.fields, tags: StoredTags });
const decode = Schema.decodeUnknownEffect(Schema.Array(TemplateRow));

export const makeTemplates = (sql: SqlClient.SqlClient) => {
  // Pinned first, then by title as a person reads it (case aside), the id breaking ties.
  const all = run(
    Effect.flatMap(
      sql`SELECT n.id, n.title, n.body, n.tags, n.updated_at
          FROM notes n
          LEFT JOIN pins p ON p.note_id = n.id
          WHERE ${sql.literal(ALIVE)}
            AND EXISTS (SELECT 1 FROM json_each(n.tags) WHERE lower(value) = ${TEMPLATE_TAG})
          ORDER BY (p.note_id IS NOT NULL) DESC, n.title COLLATE NOCASE, n.id`,
      (rows) => Effect.orDie(decode(rows)),
    ),
  );
  return {
    /** Every live `kind:template` note, pinned first, then by title. */
    templates: all,
    /** The template with this id, else the one with this exact title (any case); fails when none. */
    template: (ref: string) =>
      Effect.flatMap(all, (found) => {
        const wanted = ref.trim().toLowerCase();
        const hit =
          found.find((t) => t.id === ref.trim()) ??
          found.find((t) => t.title.trim().toLowerCase() === wanted);
        return hit ? Effect.succeed(hit) : Effect.fail(new TemplateNotFound({ ref }));
      }),
  };
};
