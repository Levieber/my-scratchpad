// The server's scheduled backups, listed only: downloading one stays with the operator
// (docs/backups.md).
import * as Command from "effect/cli/Command";
import * as Effect from "effect/Effect";

import { out, reported } from "@/cli/root";
import { Client } from "@/client/client";

export const backups = Command.make(
  "backups",
  {},
  Effect.fn(function* () {
    const list = yield* (yield* Client).backups();
    yield* out(list, () =>
      list.enabled
        ? list.backups.map((b) => `${b.name}  ${b.taken_at}`).join("\n") || "(no backups yet)"
        : "(no backups: the server has no backup bucket)",
    );
  }, reported),
).pipe(Command.withDescription("List the server's scheduled backups, newest first"));
