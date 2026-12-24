// Trying a note's text or a search on sample notes, before writing it in a real one.
import * as Command from "effect/cli/Command";
import * as Flag from "effect/cli/Flag";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import { many, tz, words } from "@/cli/flags";
import { out, readText, reported, textArg, usage } from "@/cli/root";
import { Client } from "@/client/client";
import { formatPlayground, readSample, type SampleNote } from "@/modules/docs/domain/playground";
import { deviceTimeZone } from "@/modules/properties/domain/properties";

/** The file's list as it is: the server says what is wrong with a note in it. */
const notesIn = (path: string) =>
  Effect.flatMap(readText(path), (text) =>
    Effect.try({
      try: () => JSON.parse(text) as SampleNote[],
      catch: () => usage(`${path} is not JSON.`),
    }),
  );

export const tryOut = Command.make(
  "try",
  {
    text: words("text"),
    note: many("note", "A sample note as 'Title #tag #property:value' (repeatable)"),
    notes: Flag.String("notes").pipe(
      Flag.withDescription("A JSON file with a list of { title, tags, body, parent }"),
      Flag.optional,
    ),
    query: Flag.String("query").pipe(
      Flag.withAlias("q"),
      Flag.withDescription(
        "A search to run over the sample notes; with it, the text is given as words, not piped",
      ),
      Flag.optional,
    ),
    today: Flag.String("today").pipe(
      Flag.withDescription("Run as if it were this day: 2026-12-31"),
      Flag.optional,
    ),
    tz,
  },
  Effect.fn(function* (a) {
    const query = Option.getOrUndefined(a.query);
    // A shell whose input stays open would keep a search waiting for a text that never comes.
    const body = a.text.length || query === undefined ? yield* textArg(a.text) : "";
    if (!body && query === undefined) {
      yield* usage("Nothing to try: pass a note's text, pipe it, or give --query.");
      return;
    }
    const listed = Option.isSome(a.notes) ? yield* notesIn(a.notes.value) : [];
    const result = yield* (yield* Client).playground(
      {
        ...(body && { body }),
        ...(query !== undefined && { query }),
        ...(Option.isSome(a.today) && { today: a.today.value }),
        notes: [...listed, ...a.note.map(readSample)],
      },
      Option.getOrUndefined(a.tz) ?? deviceTimeZone(),
    );
    yield* out(result, () => formatPlayground(result));
    if (result.problems.length) process.exitCode = 1;
  }, reported),
).pipe(
  Command.withDescription(
    "Try a note's text (its component blocks) or a --query on sample notes; stores nothing, and exits 1 when a block has a problem",
  ),
);
