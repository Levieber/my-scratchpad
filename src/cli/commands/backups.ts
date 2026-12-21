// Your own scheduled backups, listed, plus triggering a full server snapshot for admins
// (docs/backups.md).
import * as Command from "effect/cli/Command";
import * as Effect from "effect/Effect";

import { out, reported } from "@/cli/root";
import { Client } from "@/client/client";

const run = Command.make(
  "run",
  {},
  Effect.fn(function* () {
    const result = yield* (yield* Client).runBackup();
    yield* out(result, () => {
      const kb = (result.bytes / 1024).toFixed(1);
      return `backup taken (${result.count} user${result.count === 1 ? "" : "s"}, ${kb} KB, ${result.pruned} pruned)`;
    });
  }, reported),
).pipe(Command.withDescription("Trigger a backup snapshot of all users now (admin only)"));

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
).pipe(
  Command.withDescription("List your scheduled backups, newest first"),
  Command.withSubcommands([run]),
);
