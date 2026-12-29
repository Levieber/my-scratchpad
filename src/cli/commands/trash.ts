// Trash: what `pad rm` and `pad views rm` moved there, to bring back or end for good.
import * as Argument from "effect/cli/Argument";
import * as Command from "effect/cli/Command";
import * as Effect from "effect/Effect";

import { day } from "@/cli/format";
import { doEach, outList, reported, usage } from "@/cli/root";
import { ApiError, Client } from "@/client/client";
import { type Trash, TRASH_DAYS } from "@/modules/notes/domain/trash";

const trashLines = (t: Trash) => [
  ...t.notes.map(
    (n) => `${n.id}  ${n.title}  (deleted ${day(n.deleted_at)}, gone ${day(n.purge_at)})`,
  ),
  ...t.views.map(
    (v) => `@${v.name}  ${v.query}  (view, deleted ${day(v.deleted_at)}, gone ${day(v.purge_at)})`,
  ),
];

/** The note (by id) or the view (by id or name) in the trash that `target` names. */
const findIn = (trash: Trash, target: string) => {
  const note = trash.notes.find((n) => n.id === target);
  if (note) return { kind: "note" as const, id: note.id, label: note.title };
  const name = target.replace(/^@/, "").toLowerCase();
  const view = trash.views.find((v) => v.id === target || v.name.toLowerCase() === name);
  if (view) return { kind: "view" as const, id: view.id, label: view.name };
  return undefined;
};

const inTrash = Effect.fn(function* (trash: Trash, target: string) {
  const found = findIn(trash, target);
  if (found) return found;
  return yield* new ApiError({
    status: 404,
    message: `Nothing named "${target}" in the trash (pad trash lists it).`,
  });
});

const asTyped = (name: string) => name.trim().replace(/^@/, "").replace(/\s+/g, " ").toLowerCase();

/**
 * Refuses names that together, side by side, are the name of one view in the trash: someone left
 * out its quotes, and each word alone may be another thing there, to be deleted for good.
 */
const quoted = (trash: Trash, targets: readonly string[], command: "restore" | "purge") => {
  const words = targets.map(asTyped);
  const view = trash.views.find(({ name }) => {
    const whole = asTyped(name);
    return words.some((word, start) => {
      let joined = word;
      for (let next = start + 1; next < words.length && joined.length < whole.length; next++) {
        joined += ` ${words[next]}`;
        if (joined === whole) return true;
      }
      return false;
    });
  });
  return view
    ? usage(
        `"${view.name}" is the name of one view in the trash, and without quotes it reads as several names. Nothing was changed. For that view: pad trash ${command} "${view.name}". For things with those names, give each a command of its own.`,
      )
    : Effect.void;
};

const targets = Argument.String("id-or-view-name").pipe(Argument.atLeast(1));

export const trash = Command.make(
  "trash",
  {},
  Effect.fn(function* () {
    const t = yield* (yield* Client).trash();
    yield* outList(t, trashLines(t), "(no notes or views in the trash)");
  }, reported),
).pipe(
  Command.withDescription(`Trash: notes and views deleted in the last ${TRASH_DAYS} days`),
  Command.withSubcommands([
    Command.make(
      "restore",
      { targets },
      Effect.fn(function* (a) {
        const client = yield* Client;
        const held = yield* client.trash();
        yield* quoted(held, a.targets, "restore");
        yield* doEach(
          a.targets,
          Effect.fnUntraced(function* (target) {
            const { id, kind, label } = yield* inTrash(held, target);
            const { problems } = yield* kind === "note"
              ? client.restore(id)
              : client.restoreView(id);
            return { data: { restored: id, kind, problems }, line: `restored ${label}`, problems };
          }),
        );
      }, reported),
    ).pipe(Command.withDescription("Bring notes (by id) or views (by name) back")),
    Command.make(
      "purge",
      { targets },
      Effect.fn(function* (a) {
        const client = yield* Client;
        const held = yield* client.trash();
        yield* quoted(held, a.targets, "purge");
        // What goes can't come back, and a name that isn't there may be a slip in the others too.
        const missing = a.targets.filter((target) => !findIn(held, target));
        if (missing.length && a.targets.length > 1)
          return yield* usage(
            `Not in the trash: ${missing.map((name) => `"${name}"`).join(", ")}. Nothing was deleted (pad trash lists what is there).`,
          );
        return yield* doEach(
          a.targets,
          Effect.fnUntraced(function* (target) {
            const { id, kind, label } = yield* inTrash(held, target);
            yield* kind === "note" ? client.purge(id) : client.purgeView(id);
            return {
              data: { purged: id, kind },
              line: `deleted ${label} permanently (it stays in backups until they expire)`,
            };
          }),
        );
      }, reported),
    ).pipe(
      Command.withDescription(
        "Delete notes or views in the trash permanently, without asking, or none if one isn't there; they stay in backups until those expire",
      ),
    ),
  ]),
);
