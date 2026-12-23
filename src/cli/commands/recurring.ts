// Recurring notes: templates with `every:` and `next:` that the server makes notes from when due.
import * as Command from "effect/cli/Command";
import * as Effect from "effect/Effect";

import { id } from "@/cli/flags";
import { line } from "@/cli/format";
import { out, outSaved, reported } from "@/cli/root";
import { Client } from "@/client/client";

export const recurring = Command.make(
  "recurring",
  {},
  Effect.fn(function* () {
    const rules = yield* (yield* Client).recurring();
    yield* out(
      rules,
      () =>
        rules
          .map(
            (r) =>
              `${r.id}  ${r.next ?? "no date"}  ${r.cycle ?? "no cycle"}${r.until ? ` until ${r.until}` : ""}  ${r.title}` +
              (r.target ? `  → ${r.target.title}` : "") +
              r.problems.map(({ message }) => `\n  ! ${message}`).join(""),
          )
          .join("\n") || "(no recurring notes)",
    );
  }, reported),
).pipe(
  Command.withDescription(
    "List recurring notes: templates (kind:template) tagged every:<cycle> and next:<date>",
  ),
  Command.withSubcommands([
    Command.make(
      "run",
      {},
      Effect.fn(function* () {
        const { created } = yield* (yield* Client).runRecurring();
        yield* out({ created }, () => created.map(line).join("\n") || "(nothing is due)");
      }, reported),
    ).pipe(Command.withDescription("Make the notes that are due now")),
    Command.make(
      "now",
      { id },
      Effect.fn(function* (a) {
        const { created } = yield* (yield* Client).runRecurringNow(a.id);
        yield* out({ created }, () => created.map(line).join("\n"));
      }, reported),
    ).pipe(Command.withDescription("Make a recurring note's next note now, whatever the day")),
    Command.make(
      "skip",
      { id },
      Effect.fn(function* (a) {
        const template = yield* (yield* Client).skipRecurring(a.id);
        yield* outSaved(template, () => `skipped: ${line(template)}`);
      }, reported),
    ).pipe(Command.withDescription("Move a recurring note's next date one cycle on, no note made")),
  ]),
);
