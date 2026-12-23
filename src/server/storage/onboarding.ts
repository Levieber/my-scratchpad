// An account's first steps: which of its notes are the starter ones.
import * as Effect from "effect/Effect";
import type * as SqlClient from "effect/sql/SqlClient";

import { SERVER_AUTHOR } from "@/shared/activity";
import type { StarterName, StarterNote, StarterResult, StarterText } from "@/shared/onboarding";

import type { makeNotes } from "./notes";
import { byServer } from "./origin";
import { nowIso, run } from "./sql";

type StarterIds = Partial<Record<StarterName, string>>;
type StoredNote = { id: string; title: string; parent_id: string | null };

export const makeOnboarding = (
  sql: SqlClient.SqlClient,
  userId: string,
  notes: Pick<ReturnType<typeof makeNotes>, "create" | "update">,
) => {
  const mine = sql`owner_id = ${userId}`;

  /** Makes the starter notes that aren't there; one that is stays as the person left it. */
  const addStarterNotes = (texts: readonly StarterText[]) =>
    Effect.gen(function* () {
      const [row] = yield* sql<{ notes: string }>`SELECT notes FROM onboarding WHERE ${mine}`;
      const before = JSON.parse(row?.notes ?? "{}") as StarterIds;
      const ids: StarterIds = {};
      const answer: StarterNote[] = [];
      for (const { name, under, title, tags, body } of texts) {
        const parent_id = under ? ids[under]! : null;
        const [kept] = yield* sql<StoredNote>`
            SELECT id, title, parent_id FROM notes
            WHERE ${mine} AND id = ${before[name] ?? ""} AND deleted_at IS NULL`;
        // Still under a page that was deleted and made again: it goes with the new one, unless the
        // person has put that page's own page under it, which would make a loop.
        if (under && kept?.parent_id && kept.parent_id === before[under])
          yield* notes
            .update(kept.id, { parent_id }, SERVER_AUTHOR)
            .pipe(Effect.catchTag("InvalidParent", () => Effect.void));
        const { id, title: now } =
          kept ?? (yield* notes.create({ title, tags, body, parent_id }, SERVER_AUTHOR));
        ids[name] = id;
        answer.push({ name, id, title: now, created: !kept });
      }
      const stored = JSON.stringify(ids);
      yield* sql`INSERT INTO onboarding ${sql.insert({
        owner_id: userId,
        notes: stored,
        created_at: yield* nowIso,
      })} ON CONFLICT(owner_id) DO UPDATE SET notes = ${stored}`;
      return { notes: answer } satisfies StarterResult;
    }).pipe(sql.withTransaction, byServer, Effect.orDie);

  return {
    addStarterNotes,

    /** For an account just made or claimed: one that holds notes already is left as it is. */
    welcome: (texts: readonly StarterText[]) =>
      run(
        Effect.gen(function* () {
          const held = yield* sql`SELECT 1 FROM notes WHERE ${mine} LIMIT 1`;
          if (!held.length) yield* addStarterNotes(texts);
        }),
      ),
  };
};
