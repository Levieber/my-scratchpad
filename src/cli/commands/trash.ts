// Recently deleted: what `pad rm` and `pad views rm` moved there, to bring back or end for good.
import * as Argument from "effect/cli/Argument";
import * as Command from "effect/cli/Command";
import * as Effect from "effect/Effect";

import { t } from "@/cli/i18n";
import { out, reported } from "@/cli/root";
import { Client, failure } from "@/client/client";
import { type Trash, TRASH_DAYS } from "@/shared/trash";

const trashLines = (trash: Trash) =>
  [
    ...trash.notes.map(
      (n) =>
        `${n.id}  ${n.title}  ${t.cli.deletedOn(t.cli.date.day(n.deleted_at), t.cli.date.day(n.purge_at))}`,
    ),
    ...trash.views.map(
      (v) =>
        `@${v.name}  ${v.query}  ${t.cli.viewDeletedOn(t.cli.date.day(v.deleted_at), t.cli.date.day(v.purge_at))}`,
    ),
  ].join("\n") || t.cli.trashEmpty;

/** The note (by id) or the view (by id or name) in the trash that `target` names. */
const inTrash = Effect.fn(function* (target: string) {
  const trash = yield* (yield* Client).trash();
  const note = trash.notes.find((n) => n.id === target);
  if (note) return { kind: "note" as const, id: note.id, label: note.title };
  const name = target.replace(/^@/, "").toLowerCase();
  const view = trash.views.find((v) => v.id === target || v.name.toLowerCase() === name);
  if (view) return { kind: "view" as const, id: view.id, label: view.name };
  return yield* failure(404, (d) => d.cli.notInTrash(target));
});

const target = Argument.String("id-or-view-name");

export const trash = Command.make(
  "trash",
  {},
  Effect.fn(function* () {
    const deleted = yield* (yield* Client).trash();
    yield* out(deleted, () => trashLines(deleted));
  }, reported),
).pipe(
  Command.withDescription(t.cli.help.trash(TRASH_DAYS)),
  Command.withSubcommands([
    Command.make(
      "restore",
      { target },
      Effect.fn(function* (a) {
        const found = yield* inTrash(a.target);
        const client = yield* Client;
        if (found.kind === "note") yield* client.restore(found.id);
        else yield* client.restoreView(found.id);
        yield* out({ restored: found.id, kind: found.kind }, () => t.cli.restored(found.label));
      }, reported),
    ).pipe(Command.withDescription(t.cli.help.trashRestore)),
    Command.make(
      "purge",
      { target },
      Effect.fn(function* (a) {
        const found = yield* inTrash(a.target);
        const client = yield* Client;
        if (found.kind === "note") yield* client.purge(found.id);
        else yield* client.purgeView(found.id);
        yield* out({ purged: found.id, kind: found.kind }, () => t.cli.purged(found.label));
      }, reported),
    ).pipe(Command.withDescription(t.cli.help.trashPurge)),
  ]),
);
