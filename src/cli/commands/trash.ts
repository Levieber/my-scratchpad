// Recently deleted: what `pad rm` and `pad views rm` moved there, to bring back or end for good.
import * as Argument from "effect/cli/Argument";
import * as Command from "effect/cli/Command";
import * as Effect from "effect/Effect";

import { out, outNote, reported } from "@/cli/root";
import { ApiError, Client } from "@/client/client";
import { type Trash, TRASH_DAYS } from "@/shared/trash";

const day = (iso: string) => iso.slice(0, 10);

const trashLines = (t: Trash) =>
  [
    ...t.notes.map(
      (n) => `${n.id}  ${n.title}  (deleted ${day(n.deleted_at)}, gone ${day(n.purge_at)})`,
    ),
    ...t.views.map(
      (v) =>
        `@${v.name}  ${v.query}  (view, deleted ${day(v.deleted_at)}, gone ${day(v.purge_at)})`,
    ),
  ].join("\n") || "(Recently deleted is empty)";

/** The note (by id) or the view (by id or name) in the trash that `target` names. */
const inTrash = Effect.fn(function* (target: string) {
  const trash = yield* (yield* Client).trash();
  const note = trash.notes.find((n) => n.id === target);
  if (note) return { kind: "note" as const, id: note.id, label: note.title };
  const name = target.replace(/^@/, "").toLowerCase();
  const view = trash.views.find((v) => v.id === target || v.name.toLowerCase() === name);
  if (view) return { kind: "view" as const, id: view.id, label: view.name };
  return yield* new ApiError({
    status: 404,
    message: `Nothing named "${target}" in Recently deleted (pad trash lists it).`,
  });
});

const target = Argument.String("id-or-view-name");

export const trash = Command.make(
  "trash",
  {},
  Effect.fn(function* () {
    const t = yield* (yield* Client).trash();
    yield* out(t, () => trashLines(t));
  }, reported),
).pipe(
  Command.withDescription(
    `Recently deleted: notes and views deleted in the last ${TRASH_DAYS} days`,
  ),
  Command.withSubcommands([
    Command.make(
      "restore",
      { target },
      Effect.fn(function* (a) {
        const found = yield* inTrash(a.target);
        const client = yield* Client;
        const problems =
          found.kind === "note"
            ? (yield* client.restore(found.id)).problems
            : yield* Effect.as(client.restoreView(found.id), []);
        yield* outNote({ problems }, () => `restored ${found.label}`, {
          restored: found.id,
          kind: found.kind,
          problems,
        });
      }, reported),
    ).pipe(Command.withDescription("Bring a note (by id) or a view (by name) back")),
    Command.make(
      "purge",
      { target },
      Effect.fn(function* (a) {
        const found = yield* inTrash(a.target);
        const client = yield* Client;
        if (found.kind === "note") yield* client.purge(found.id);
        else yield* client.purgeView(found.id);
        yield* out(
          { purged: found.id, kind: found.kind },
          () => `deleted ${found.label} permanently (it stays in backups until they expire)`,
        );
      }, reported),
    ).pipe(
      Command.withDescription(
        "Delete a note or view in Recently deleted permanently; it stays in backups until they expire",
      ),
    ),
  ]),
);
