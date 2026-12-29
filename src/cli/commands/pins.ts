// The notes pinned to the home page.
import * as Command from "effect/cli/Command";
import * as Effect from "effect/Effect";

import { ids } from "@/cli/flags";
import { line } from "@/cli/format";
import { doEach, outList, reported } from "@/cli/root";
import { Client } from "@/client/client";
import { MAX_PINS } from "@/modules/notes/domain/pins";

export const pins = Command.make(
  "pins",
  {},
  Effect.fn(function* () {
    const notes = yield* (yield* Client).pins();
    yield* outList(notes, notes.map(line), "(no pinned notes)");
  }, reported),
).pipe(Command.withDescription("List the pinned notes"));

export const pin = Command.make(
  "pin",
  { ids },
  Effect.fn(function* (a) {
    const client = yield* Client;
    yield* doEach(a.ids, (id) =>
      Effect.as(client.pin(id), { data: { pinned: id }, line: `pinned ${id}` }),
    );
  }, reported),
).pipe(Command.withDescription(`Pin notes to the home page (at most ${MAX_PINS})`));

export const unpin = Command.make(
  "unpin",
  { ids },
  Effect.fn(function* (a) {
    const client = yield* Client;
    yield* doEach(a.ids, (id) =>
      Effect.as(client.unpin(id), { data: { unpinned: id }, line: `unpinned ${id}` }),
    );
  }, reported),
).pipe(Command.withDescription("Unpin notes"));
