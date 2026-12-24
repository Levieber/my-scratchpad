// Filling in a note's form: each submission becomes a note under the form's page.
import * as Command from "effect/cli/Command";
import * as Flag from "effect/cli/Flag";
import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import { id, many, tz } from "@/cli/flags";
import { out, outSaved, reported, usage } from "@/cli/root";
import { Client } from "@/client/client";
import { submitForm } from "@/client/forms";
import { deviceTimeZone } from "@/modules/properties/domain/properties";

/** `name=value` pairs, the value being everything after the first `=`. */
const readAnswers = (pairs: readonly string[]) => {
  const answers: Record<string, string> = {};
  for (const pair of pairs) {
    const at = pair.indexOf("=");
    if (at < 1) return null;
    answers[pair.slice(0, at).trim()] = pair.slice(at + 1);
  }
  return answers;
};

export const form = Command.make(
  "form",
  {
    id,
    field: many("field", "An answer as name=value (repeatable)"),
    nth: Flag.Int("form").pipe(
      Flag.withDescription("Which form of the note, from 1 (the first without it)"),
      Flag.optional,
    ),
    tz,
  },
  Effect.fn(function* (a) {
    const answers = readAnswers(a.field);
    if (!answers) {
      yield* usage("Write each answer as --field name=value.");
      return;
    }
    const result = yield* submitForm(yield* Client, a.id, answers, {
      form: Option.getOrUndefined(a.nth),
      tz: Option.getOrUndefined(a.tz) ?? deviceTimeZone(),
    });
    if (result.ok) {
      yield* outSaved(result.note, () => result.note.id);
      return;
    }
    yield* out({ errors: result.errors }, () =>
      result.errors.map((e) => `${e.field}: ${e.message}`).join("\n"),
    );
    yield* Console.error("pad: the form was not submitted");
    process.exitCode = 1;
  }, reported),
).pipe(
  Command.withDescription(
    "Submit a note's pad-form: --field name=value for each answer; prints the new note's id",
  ),
);
