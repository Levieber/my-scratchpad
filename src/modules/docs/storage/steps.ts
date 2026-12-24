// The steps of an account's checklist, finished by what its person writes or their app reports.
import * as Effect from "effect/Effect";
import type * as SqlClient from "effect/sql/SqlClient";

import { ONBOARDING_STEPS, type OnboardingStep, stepsIn } from "@/modules/docs/domain/onboarding";
import type { Note } from "@/shared/domain/domain";
import { nowIso } from "@/shared/storage/sql";

type Row = { steps: string; dismissed_at: string | null };

export const makeSteps = (
  sql: SqlClient.SqlClient,
  userId: string,
  touch: () => Effect.Effect<void>,
) => {
  const mine = sql`owner_id = ${userId}`;

  /**
   * Marks steps finished, for good: undoing what finished one doesn't bring it back. The last one
   * closes the checklist. An account without a checklist has nothing to mark.
   */
  const finish = Effect.fnUntraced(function* (taken: readonly OnboardingStep[]) {
    const [row] = yield* sql<Row>`SELECT steps, dismissed_at FROM onboarding WHERE ${mine}`;
    if (!row) return;
    const before = JSON.parse(row.steps) as OnboardingStep[];
    const done = ONBOARDING_STEPS.filter((s) => before.includes(s) || taken.includes(s));
    if (done.length === before.length) return;
    const over = done.length === ONBOARDING_STEPS.length;
    yield* sql`UPDATE onboarding SET ${sql.update({
      steps: JSON.stringify(done),
      dismissed_at: row.dismissed_at ?? (over ? yield* nowIso : null),
    })} WHERE ${mine}`;
    yield* touch();
  });

  return {
    finish,

    /** For a note being written, inside its transaction. An agent's writes teach nobody. */
    wrote: (before: Note | undefined, after: Note, author: string) =>
      author === "human" ? finish(stepsIn(before, after)) : Effect.void,
  };
};

export type Steps = ReturnType<typeof makeSteps>;
