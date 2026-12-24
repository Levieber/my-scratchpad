// An account's first steps: which of its notes are the starter ones, and its checklist.
import * as Effect from "effect/Effect";
import type * as SqlClient from "effect/sql/SqlClient";

import { byServer } from "@/modules/access/storage/origin";
import { SERVER_AUTHOR } from "@/modules/activity/domain/activity";
import {
  type Onboarding,
  ONBOARDING_STEPS,
  type OnboardingPatch,
  type OnboardingStep,
  STARTER_NAMES,
  type StarterName,
  type StarterNote,
  type StarterResult,
  type StarterText,
} from "@/modules/docs/domain/onboarding";
import type { makeNotes } from "@/modules/notes/storage/notes";
import { nowIso, run } from "@/shared/storage/sql";

import type { Steps } from "./steps";

type StarterIds = Partial<Record<StarterName, string>>;
type Row = { notes: string; steps: string; dismissed_at: string | null };
type StoredNote = { id: string; title: string; parent_id: string | null };

export const makeOnboarding = (
  sql: SqlClient.SqlClient,
  userId: string,
  {
    notes,
    steps,
    touch,
  }: {
    notes: Pick<ReturnType<typeof makeNotes>, "create" | "update">;
    steps: Pick<Steps, "finish">;
    touch: () => Effect.Effect<void>;
  },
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

  const read = Effect.gen(function* () {
    const [row] = yield* sql<Row>`
      SELECT notes, steps, dismissed_at FROM onboarding WHERE ${mine}`;
    const done = JSON.parse(row?.steps ?? "[]") as OnboardingStep[];
    const ids = JSON.parse(row?.notes ?? "{}") as StarterIds;
    const held = yield* sql<{ id: string; title: string }>`
      SELECT id, title FROM notes
      WHERE ${mine} AND id IN ${sql.in(Object.values(ids))} AND deleted_at IS NULL`;
    return {
      steps: ONBOARDING_STEPS.map((name) => ({ name, done: done.includes(name) })),
      dismissed: !row || row.dismissed_at !== null,
      notes: STARTER_NAMES.flatMap((name) => {
        const note = held.find((n) => n.id === ids[name]);
        return note ? [{ name, ...note }] : [];
      }),
    } satisfies Onboarding;
  });

  return {
    addStarterNotes,

    onboarding: run(read),

    /** Closes or reopens the checklist, which starts one where there was none; marks steps. */
    updateOnboarding: ({ dismissed, done = [] }: OnboardingPatch) =>
      run(
        Effect.gen(function* () {
          yield* steps.finish(done);
          if (dismissed !== undefined) {
            const now = yield* nowIso;
            const dismissed_at = dismissed ? now : null;
            yield* sql`INSERT INTO onboarding ${sql.insert({
              owner_id: userId,
              dismissed_at,
              created_at: now,
            })} ON CONFLICT(owner_id) DO UPDATE SET dismissed_at = ${dismissed_at}`;
            yield* touch();
          }
          return yield* read;
        }).pipe(sql.withTransaction),
      ),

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
