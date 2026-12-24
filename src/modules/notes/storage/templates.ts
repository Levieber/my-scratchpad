// Templates: live notes tagged `kind:template`, to make new notes from.
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import type * as SqlClient from "effect/sql/SqlClient";

import { TEMPLATE_TAG } from "@/modules/notes/domain/templates";
import { Template } from "@/shared/domain/domain";
import { AmbiguousTemplate, TemplateNotFound } from "@/shared/storage/errors";
import { run } from "@/shared/storage/sql";

import { ALIVE, StoredTags } from "./rows";

const TemplateRow = Schema.Struct({ ...Template.fields, tags: StoredTags });
const decode = Schema.decodeUnknownEffect(Schema.Array(TemplateRow));

export const makeTemplates = (sql: SqlClient.SqlClient, userId: string) => {
  // Pinned first, then by title as a person reads it (case aside), the id breaking ties.
  const all = run(
    Effect.flatMap(
      sql`SELECT n.id, n.title, n.body, n.tags, n.updated_at
          FROM notes n
          LEFT JOIN pins p ON p.note_id = n.id
          WHERE n.owner_id = ${userId} AND ${sql.literal(ALIVE)}
            AND EXISTS (SELECT 1 FROM json_each(n.tags) WHERE value = ${TEMPLATE_TAG})
          ORDER BY (p.note_id IS NOT NULL) DESC, n.title COLLATE NOCASE, n.id`,
      (rows) => Effect.orDie(decode(rows)),
    ),
  );
  return {
    /** Every live `kind:template` note, pinned first, then by title. */
    templates: all,
    /**
     * The template with this id, else the one with this exact title (any case). Fails when none
     * has it, and when several share the title: picking one for the caller would be a guess.
     */
    template: (ref: string) =>
      Effect.gen(function* () {
        const found = yield* all;
        const byId = found.find((t) => t.id === ref.trim());
        if (byId) return byId;
        const wanted = ref.trim().toLowerCase();
        const named = found.filter((t) => t.title.trim().toLowerCase() === wanted);
        if (named.length > 1)
          return yield* new AmbiguousTemplate({ ref, ids: named.map((t) => t.id) });
        return named[0] ?? (yield* new TemplateNotFound({ ref }));
      }),
  };
};
