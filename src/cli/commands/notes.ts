// Creating, reading, changing and deleting one note.
import { tmpdir } from "node:os";
import { join } from "node:path";

import * as Argument from "effect/cli/Argument";
import * as Command from "effect/cli/Command";
import * as Flag from "effect/cli/Flag";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import { id, kind, parent, tag, title, words } from "@/cli/flags";
import { full, line } from "@/cli/format";
import { out, reported, textArg, usage } from "@/cli/root";
import { ApiError, Client } from "@/client/client";
import { TRASH_DAYS } from "@/shared/trash";

// No --tag means "leave the tags alone", not "no tags".
const tagsOrUndefined = (tags: readonly string[]) => (tags.length ? [...tags] : undefined);

// `--parent none` is the top; no flag leaves the note where it is.
const parentOf = (flag: Option.Option<string>) =>
  Option.match(flag, { onNone: () => undefined, onSome: (p) => (p === "none" ? null : p) });

export const add = Command.make(
  "add",
  { text: words("text"), title, tag, kind, parent },
  Effect.fn(function* (a) {
    const body = yield* textArg(a.text);
    if (!body && Option.isNone(a.title)) {
      yield* usage("Nothing to add: pass text or pipe stdin.");
      return;
    }
    const n = yield* (yield* Client).create({
      title: Option.getOrUndefined(a.title),
      body,
      tags: tagsOrUndefined(a.tag),
      kind: Option.getOrUndefined(a.kind),
      parent_id: parentOf(a.parent),
    });
    yield* out(n, () => n.id);
  }, reported),
).pipe(Command.withAlias("new"), Command.withDescription("Create a note (text or stdin)"));

export const show = Command.make(
  "show",
  { id },
  Effect.fn(function* (a) {
    const n = yield* (yield* Client).get(a.id);
    yield* out(n, () => full(n));
  }, reported),
).pipe(Command.withAlias("cat"), Command.withDescription("Print a note"));

export const append = Command.make(
  "append",
  { id, text: words("text") },
  Effect.fn(function* (a) {
    const text = yield* textArg(a.text);
    if (!text) {
      yield* usage("Nothing to append.");
      return;
    }
    const n = yield* (yield* Client).append(a.id, text);
    yield* out(n, () => n.id);
  }, reported),
).pipe(Command.withDescription("Append a line (text or stdin)"));

export const replace = Command.make(
  "replace",
  {
    id,
    old: Argument.String("old"),
    new: Argument.String("new"),
    all: Flag.Boolean("all").pipe(
      Flag.withDescription("Replace every occurrence; without it, old must be there exactly once"),
      Flag.withDefault(false),
    ),
    ifMatch: Flag.String("if-match").pipe(
      Flag.withDescription("The note's updated_at you based this on: refused if it changed since"),
      Flag.optional,
    ),
  },
  Effect.fn(function* (a) {
    if (!a.old) {
      yield* usage("Nothing to replace: old is empty.");
      return;
    }
    const n = yield* (yield* Client).replace(
      a.id,
      [{ old: a.old, new: a.new, ...(a.all && { replace_all: true }) }],
      { ifMatch: Option.getOrUndefined(a.ifMatch) },
    );
    yield* out(n, () => n.id);
  }, reported),
).pipe(Command.withDescription("Replace exact text in a note's body (all or none)"));

export const edit = Command.make(
  "edit",
  { id },
  Effect.fn(function* (a) {
    const c = yield* Client;
    const n = yield* c.get(a.id);
    const file = join(tmpdir(), `pad-${n.id}.md`);
    const editor = process.env["VISUAL"] ?? process.env["EDITOR"] ?? "vi";
    const code = yield* Effect.promise(async () => {
      await Bun.write(file, n.body);
      return Bun.spawn([...editor.split(" "), file], { stdio: ["inherit", "inherit", "inherit"] })
        .exited;
    });
    if (code !== 0) {
      yield* new ApiError({
        status: 1,
        message: "Editor exited with an error; note unchanged.",
      });
      return;
    }
    const body = yield* Effect.promise(() => Bun.file(file).text());
    if (body === n.body) {
      yield* out(n, () => "unchanged");
      return;
    }
    const u = yield* c.update(n.id, { body });
    yield* out(u, () => u.id);
  }, reported),
).pipe(Command.withDescription("Edit the body in $EDITOR"));

export const set = Command.make(
  "set",
  { id, title, tag, kind, parent },
  Effect.fn(function* (a) {
    const n = yield* (yield* Client).update(a.id, {
      title: Option.getOrUndefined(a.title),
      tags: tagsOrUndefined(a.tag),
      kind: Option.getOrUndefined(a.kind),
      parent_id: parentOf(a.parent),
    });
    yield* out(n, () => line(n));
  }, reported),
).pipe(Command.withDescription("Update metadata, or move it under a page (--parent)"));

export const rm = Command.make(
  "rm",
  { id },
  Effect.fn(function* (a) {
    yield* (yield* Client).delete(a.id);
    yield* out(
      { deleted: a.id, trash: true },
      () =>
        `moved ${a.id} to Recently deleted for ${TRASH_DAYS} days (pad trash restore ${a.id} brings it back)`,
    );
  }, reported),
).pipe(
  Command.withAlias("delete"),
  Command.withDescription(`Delete a note: to Recently deleted for ${TRASH_DAYS} days (pad trash)`),
);
