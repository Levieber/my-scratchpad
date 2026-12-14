// Top-level `#space` areas shown on Home.
import * as Command from "effect/cli/Command";
import * as Effect from "effect/Effect";

import { spaceLine } from "@/cli/format";
import { t } from "@/cli/i18n";
import { out, reported } from "@/cli/root";
import { Client } from "@/client/client";

export const spaces = Command.make(
  "spaces",
  {},
  Effect.fn(function* () {
    const list = yield* (yield* Client).spaces();
    yield* out(list, () => list.map(spaceLine).join("\n") || t.cli.noSpaces);
  }, reported),
).pipe(Command.withDescription(t.cli.help.spaces));
