// The `kind:template` notes `pad add --template` makes new notes from.
import * as Command from "effect/cli/Command";
import * as Effect from "effect/Effect";

import { outList, reported } from "@/cli/root";
import { Client } from "@/client/client";

export const templates = Command.make(
  "templates",
  {},
  Effect.fn(function* () {
    const list = yield* (yield* Client).templates();
    yield* outList(
      list,
      list.map((t) => `${t.id}  ${t.title}`),
      "(no templates)",
    );
  }, reported),
).pipe(Command.withDescription("List templates (notes tagged kind:template) for add --template"));
