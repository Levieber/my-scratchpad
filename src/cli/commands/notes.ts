// Creating, reading, changing and deleting one note.
import { unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import * as Argument from "effect/cli/Argument";
import * as Command from "effect/cli/Command";
import * as Flag from "effect/cli/Flag";
import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import { id, ifMatch, many, parent, tag, title, words } from "@/cli/flags";
import { full, fullRevision, line } from "@/cli/format";
import { t } from "@/cli/i18n";
import { chomp, out, pad, readText, reported, textArg, usage } from "@/cli/root";
import { Client, failure } from "@/client/client";
import { plural, sayError, whyOf } from "@/shared/i18n";
import { sameTitle } from "@/shared/links";
import { defaultEditor } from "@/shared/platform";
import { editTags } from "@/shared/tags";
import { deriveTitle } from "@/shared/title";
import { TRASH_DAYS } from "@/shared/trash";

// No --tag means "leave the tags alone", not "no tags".
const tagsOrUndefined = (tags: readonly string[]) => (tags.length ? [...tags] : undefined);

// `--parent none` is the top; no flag leaves the note where it is.
const parentOf = (flag: Option.Option<string>) =>
  Option.match(flag, { onNone: () => undefined, onSome: (p) => (p === "none" ? null : p) });

const updateLinks = Flag.Boolean("update-links").pipe(
  Flag.withDescription(t.cli.help.updateLinks),
  Flag.withDefault(false),
);

const updatedLinksLine = (n: number) => plural(t, t.cli.updatedLinks, n);

export const add = Command.make(
  "add",
  { text: words("text"), title, tag, parent },
  Effect.fn(function* (a) {
    const body = yield* textArg(a.text);
    if (!body && Option.isNone(a.title)) {
      yield* usage((d) => d.cli.nothingToAdd);
      return;
    }
    const n = yield* (yield* Client).create({
      title: Option.getOrUndefined(a.title),
      body,
      tags: tagsOrUndefined(a.tag),
      parent_id: parentOf(a.parent),
    });
    yield* out(n, () => n.id);
  }, reported),
).pipe(Command.withAlias("new"), Command.withDescription(t.cli.help.add));

export const show = Command.make(
  "show",
  {
    id,
    rev: Flag.Int("rev").pipe(Flag.withDescription(t.cli.help.showRev), Flag.optional),
    body: Flag.Boolean("body").pipe(
      Flag.withDescription(t.cli.help.showBody),
      Flag.withDefault(false),
    ),
  },
  Effect.fn(function* (a) {
    if (a.body && (yield* pad).json) {
      yield* usage((d) => d.cli.bodyWithJson);
      return;
    }
    const client = yield* Client;
    if (Option.isSome(a.rev)) {
      const r = yield* client.revision(a.id, a.rev.value);
      yield* a.body ? Console.log(r.body) : out(r, () => fullRevision(r));
      return;
    }
    const n = yield* client.get(a.id);
    yield* a.body ? Console.log(n.body) : out(n, () => full(n));
  }, reported),
).pipe(Command.withAlias("cat"), Command.withDescription(t.cli.help.show));

export const append = Command.make(
  "append",
  { id, text: words("text"), ifMatch },
  Effect.fn(function* (a) {
    const text = yield* textArg(a.text);
    if (!text) {
      yield* usage((d) => d.cli.nothingToAppend);
      return;
    }
    const n = yield* (yield* Client).append(a.id, text, {
      ifMatch: Option.getOrUndefined(a.ifMatch),
    });
    yield* out(n, () => n.id);
  }, reported),
).pipe(Command.withDescription(t.cli.help.append));

export const replace = Command.make(
  "replace",
  {
    id,
    old: Argument.String("old"),
    new: Argument.String("new"),
    all: Flag.Boolean("all").pipe(
      Flag.withDescription(t.cli.help.replaceAll),
      Flag.withDefault(false),
    ),
    ifMatch,
  },
  Effect.fn(function* (a) {
    if (!a.old) {
      yield* usage((d) => d.cli.nothingToReplace);
      return;
    }
    const n = yield* (yield* Client).replace(
      a.id,
      [{ old: a.old, new: a.new, replace_all: a.all }],
      { ifMatch: Option.getOrUndefined(a.ifMatch) },
    );
    yield* out(n, () => n.id);
  }, reported),
).pipe(Command.withDescription(t.cli.help.replace));

/** `text` as the person leaves it in $VISUAL or $EDITOR, in `file`. */
const inEditor = (file: string, text: string) => {
  const editor = process.env["VISUAL"] ?? process.env["EDITOR"] ?? defaultEditor(process.platform);
  return Effect.tryPromise({
    try: async () => {
      await Bun.write(file, text);
      const editing = Bun.spawn([...editor.split(" "), file], {
        stdio: ["inherit", "inherit", "inherit"],
      });
      return { code: await editing.exited, edited: await Bun.file(file).text() };
    },
    catch: (e) => failure(1, (d) => d.cli.cantOpenEditor(file, editor, whyOf(e, d))),
  }).pipe(
    Effect.filterOrFail(
      ({ code }) => code === 0,
      () => failure(1, (d) => d.cli.editorFailed),
    ),
    Effect.map(({ edited }) => edited),
  );
};

export const edit = Command.make(
  "edit",
  { id, updateLinks },
  Effect.fn(function* (a) {
    const c = yield* Client;
    const n = yield* c.get(a.id);
    const file = join(tmpdir(), `pad-${n.id}.md`);
    const removed = Effect.promise(() => unlink(file).catch(() => undefined));
    const body = yield* inEditor(file, n.body).pipe(Effect.onError(() => removed));
    if (body === n.body) {
      yield* removed;
      yield* out(n, () => t.cli.unchanged);
      return;
    }
    // When the note's title came from its first line, changing that line in $EDITOR renames it.
    const nextTitle = deriveTitle(body);
    const patch =
      n.title === deriveTitle(n.body) && nextTitle !== n.title
        ? { body, title: nextTitle }
        : { body };
    // Based on the version opened: a change made while the editor was open is refused, not
    // overwritten. Whatever refuses the write, the file stays, so the text written isn't lost.
    const u = yield* c.update(n.id, patch, { ifMatch: n.updated_at }).pipe(
      Effect.mapError((e) =>
        failure(
          e.status,
          (d) => {
            const why = e.code === "noteChanged" ? d.cli.changedWhileEditing : sayError(d, e);
            // The API's messages end without a full stop, and a sentence follows.
            return `${why.replace(/\.?$/, ".")} ${d.cli.nothingSaved(file, n.id)}`;
          },
          e.code,
        ),
      ),
    );
    yield* removed;
    if (a.updateLinks) {
      const linked = !sameTitle(n.title, u.title)
        ? yield* c.renameLinks(u.id, n.title, { ifMatch: u.updated_at })
        : [];
      yield* out({ ...u, updated_links: linked }, () =>
        linked.length ? `${u.id}\n${updatedLinksLine(linked.length)}` : u.id,
      );
      return;
    }
    yield* out(u, () => u.id);
  }, reported),
).pipe(Command.withDescription(t.cli.help.edit));

/**
 * The new body from --body or --file (`-` for stdin), not both; neither leaves it be. Stdin is read
 * only when asked: a metadata change in a `while read` loop, or under a harness whose stdin never
 * closes, must not take what is piped there as the body.
 */
const newBody = Effect.fn(function* (flag: Option.Option<string>, file: Option.Option<string>) {
  if (Option.isSome(flag) && Option.isSome(file)) return yield* usage((d) => d.cli.oneBody);
  if (Option.isNone(file)) return Option.getOrUndefined(flag);
  return chomp(yield* readText(file.value === "-" ? undefined : file.value));
});

export const set = Command.make(
  "set",
  {
    id,
    body: Flag.String("body").pipe(Flag.withDescription(t.cli.help.setBody), Flag.optional),
    file: Flag.String("file").pipe(Flag.withDescription(t.cli.help.setFile), Flag.optional),
    title,
    tag: many("tag", t.cli.help.setTag),
    addTag: many("add-tag", t.cli.help.addTag),
    removeTag: many("remove-tag", t.cli.help.removeTag),
    clearTags: Flag.Boolean("clear-tags").pipe(
      Flag.withDescription(t.cli.help.clearTags),
      Flag.withDefault(false),
    ),
    parent,
    ifMatch,
    updateLinks,
  },
  Effect.fn(function* (a) {
    const editing = a.addTag.length > 0 || a.removeTag.length > 0;
    if ([a.tag.length > 0, a.clearTags, editing].filter(Boolean).length > 1) {
      yield* usage((d) => d.cli.oneTagChange);
      return;
    }
    const body = yield* newBody(a.body, a.file);
    const hasTagChange = editing || a.clearTags || a.tag.length > 0;
    if (!hasTagChange && body === undefined && Option.isNone(a.title) && Option.isNone(a.parent)) {
      yield* usage((d) => d.cli.nothingToSet);
      return;
    }
    const c = yield* Client;
    // Tags edited from the ones it has now (and --update-links needs the title before the change):
    // a change made since refuses the write rather than losing a tag or rewriting from the wrong title.
    const current = editing || a.updateLinks ? yield* c.get(a.id) : undefined;
    const patch = {
      title: Option.getOrUndefined(a.title),
      body,
      tags:
        current && editing
          ? editTags(current.tags, { add: a.addTag, remove: a.removeTag })
          : a.clearTags
            ? []
            : tagsOrUndefined(a.tag),
      parent_id: parentOf(a.parent),
    };
    const n = yield* c.update(a.id, patch, {
      ifMatch: Option.getOrUndefined(a.ifMatch) ?? current?.updated_at,
    });
    if (a.updateLinks) {
      const linked =
        current && !sameTitle(current.title, n.title)
          ? yield* c.renameLinks(n.id, current.title, { ifMatch: n.updated_at })
          : [];
      yield* out({ ...n, updated_links: linked }, () =>
        linked.length ? `${line(n)}\n${updatedLinksLine(linked.length)}` : line(n),
      );
      return;
    }
    yield* out(n, () => line(n));
  }, reported),
).pipe(Command.withDescription(t.cli.help.set));

export const rm = Command.make(
  "rm",
  { id, ifMatch },
  Effect.fn(function* (a) {
    yield* (yield* Client).delete(a.id, { ifMatch: Option.getOrUndefined(a.ifMatch) });
    yield* out({ deleted: a.id, trash: true }, () => t.cli.movedNote(a.id, TRASH_DAYS));
  }, reported),
).pipe(Command.withAlias("delete"), Command.withDescription(t.cli.help.rm(TRASH_DAYS)));
