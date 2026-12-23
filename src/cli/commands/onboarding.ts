// The first steps of an account: its starter notes.
import * as Command from "effect/cli/Command";
import * as Flag from "effect/cli/Flag";
import * as Effect from "effect/Effect";

import { out, reported } from "@/cli/root";
import { Client } from "@/client/client";
import { DOCS_LANGS } from "@/shared/docs";

const lang = Flag.Literals("lang", DOCS_LANGS).pipe(
  Flag.withDescription("The language to write them in"),
  Flag.withDefault("en" as const),
);

export const onboarding = Command.make("onboarding").pipe(
  Command.withDescription("The first steps of an account"),
  Command.withSubcommands([
    Command.make(
      "starter",
      { lang },
      Effect.fn(function* (a) {
        const result = yield* (yield* Client).addStarterNotes(a.lang);
        yield* out(result, () =>
          result.notes
            .map((n) => `${n.id}  ${n.title}${n.created ? "" : "  (already there)"}`)
            .join("\n"),
        );
      }, reported),
    ).pipe(Command.withDescription("Add the starter notes; those already there stay as they are")),
  ]),
);
