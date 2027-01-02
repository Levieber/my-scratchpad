// Creating, reading, changing and deleting one note.
import { mkdtemp, rm as removeFiles } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import * as Argument from "effect/cli/Argument";
import * as Command from "effect/cli/Command";
import * as Flag from "effect/cli/Flag";
import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import { describedApart, keptApart } from "@/cli/apart";
import { id, ids, ifMatch, many, parent, tag, title, words } from "@/cli/flags";
import { full, fullRevision, line, sectionLine } from "@/cli/format";
import {
  chomp,
  doEach,
  out,
  outSaved,
  outText,
  pad,
  readText,
  reported,
  tell,
  textArg,
  usage,
} from "@/cli/root";
import { ApiError, Client } from "@/client/client";
import { sameTitle } from "@/modules/notes/domain/links";
import type { NoteOutline } from "@/modules/notes/domain/parts";
import { localNow } from "@/modules/notes/domain/templates";
import { deriveTitle } from "@/modules/notes/domain/title";
import { TRASH_DAYS } from "@/modules/notes/domain/trash";
import { editTags } from "@/modules/properties/domain/tags";
import { clip } from "@/shared/domain/closest";
import { defaultEditor } from "@/shared/domain/platform";
import { deviceTimeZone } from "@/shared/domain/time-zone";

// No --tag means "leave the tags alone", not "no tags".
const tagsOrUndefined = (tags: readonly string[]) => (tags.length ? [...tags] : undefined);

// `--parent none` is the top; no flag leaves the note where it is.
const parentOf = (flag: Option.Option<string>) =>
  Option.match(flag, { onNone: () => undefined, onSome: (p) => (p === "none" ? null : p) });

const updateLinks = Flag.Boolean("update-links").pipe(
  Flag.withDescription(
    "After a title change, rewrite [[Old title]] links in other live notes to the new title",
  ),
  Flag.withDefault(false),
);

const tellUpdatedLinks = (count: number) =>
  count ? tell(`updated links in ${count} ${count === 1 ? "note" : "notes"}`) : Effect.void;

const template = Flag.String("template").pipe(
  Flag.withDescription(
    "Make it from a kind:template note (its id or title; `pad templates` lists them): text, --title and --tag replace or join what it has",
  ),
  Flag.optional,
);

export const add = Command.make(
  "add",
  { text: words("text"), title, tag, parent, template },
  Effect.fn(function* (a) {
    const body = yield* textArg(a.text);
    if (!body && Option.isNone(a.title) && Option.isNone(a.template)) {
      yield* usage("Nothing to add: pass text or pipe stdin.");
      return;
    }
    const n = yield* (yield* Client).create({
      title: Option.getOrUndefined(a.title),
      body: body || undefined,
      tags: tagsOrUndefined(a.tag),
      parent_id: parentOf(a.parent),
      // The date and time the template fills in are this device's, not the server's.
      ...Option.match(a.template, {
        onNone: () => ({}),
        onSome: (ref) => ({ template: ref, now: localNow(deviceTimeZone() ?? "UTC") }),
      }),
    });
    yield* outSaved(n, () => n.id);
  }, reported),
).pipe(Command.withAlias("new"), Command.withDescription("Create a note (text or stdin)"));

/** A note's sections, one on each line, and on stderr what there is to say of them. */
const outOutline = (outline: NoteOutline) =>
  Effect.gen(function* () {
    const { json } = yield* pad;
    const { sections, left_out, lines } = outline;
    if (json || sections.length) yield* out(outline, () => sections.map(sectionLine).join("\n"));
    if (json) return;
    if (!sections.length)
      yield* Console.error(`(no headings: --lines reads a part of its ${lines} lines)`);
    if (left_out)
      yield* Console.error(
        `${sections.length} of ${sections.length + left_out.sections} sections: --lines reads the others, up to line ${lines}`,
      );
  });

export const show = Command.make(
  "show",
  {
    id: id.pipe(Argument.optional),
    link: Flag.String("link").pipe(
      Flag.withDescription(
        'In place of <id>: what a [[link]] names, a title or an id, to read the note it opens: --link "Packing list"',
      ),
      Flag.optional,
    ),
    rev: Flag.Int("rev").pipe(
      Flag.withDescription("Read a past revision whole (id from `pad history`)"),
      Flag.optional,
    ),
    body: Flag.Boolean("body").pipe(
      Flag.withDescription("Only its markdown body, raw: pad show --body <id> | … | pad set <id>"),
      Flag.withDefault(false),
    ),
    outline: Flag.Boolean("outline").pipe(
      Flag.withDescription("Its sections in place of its text: the lines, size and name of each"),
      Flag.withDefault(false),
    ),
    section: Flag.String("section").pipe(
      Flag.withDescription(
        'Only this section, raw, by its name in --outline ("May > Tasks"); --section="-v" for one that starts with a dash',
      ),
      Flag.optional,
    ),
    lines: Flag.String("lines").pipe(
      Flag.withDescription("Only these lines, raw, counted from 1: 12-40, 12, or 12- to the end"),
      Flag.optional,
    ),
  },
  Effect.fn(
    function* (a) {
      const section = Option.getOrUndefined(a.section);
      const lines = Option.getOrUndefined(a.lines);
      const wantsPart = section !== undefined || lines !== undefined;
      if (section?.trim() === "" || lines?.trim() === "") {
        yield* usage("--section and --lines need a value: pad show <id> --outline lists both.");
        return;
      }
      if (a.body && (yield* pad).json) {
        yield* usage("--body prints the raw markdown; --json has it as body.");
        return;
      }
      const link = Option.getOrUndefined(a.link);
      if (Option.isSome(a.id) === (link !== undefined) || link?.trim() === "") {
        yield* usage('Name one note: pad show <id>, or pad show --link "<title or id>".');
        return;
      }
      const client = yield* Client;
      const noteId = Option.isSome(a.id) ? a.id.value : (yield* client.linked(link!)).id;
      if (a.outline) {
        const outline = yield* client.outline(noteId);
        yield* outOutline(outline);
        return;
      }
      if (wantsPart) {
        const found = yield* client.part(noteId, { section, lines }).pipe(
          Effect.mapError((e) =>
            e.code === "sectionNotFound"
              ? new ApiError({
                  status: e.status,
                  code: e.code,
                  requestId: e.requestId,
                  message: `${e.details?.rule === "sectionRepeated" ? "More than one section has the heading" : "No section is named"} "${clip(section ?? "")}": pad show ${noteId} --outline lists the name of each`,
                })
              : e,
          ),
        );
        yield* out(found, () => found.part);
        return;
      }
      if (Option.isSome(a.rev)) {
        const r = yield* client.revision(noteId, a.rev.value);
        yield* a.body ? outText(r.body) : out(r, () => fullRevision(r));
        return;
      }
      const n = yield* client.get(noteId);
      yield* a.body ? outText(n.body) : outSaved(n, () => full(n));
    },
    keptApart("show"),
    reported,
  ),
).pipe(
  Command.withAlias("cat"),
  describedApart("show", "Print a note (or a past revision with --rev)"),
);

export const append = Command.make(
  "append",
  { id, text: words("text"), ifMatch },
  Effect.fn(function* (a) {
    const text = yield* textArg(a.text);
    if (!text) {
      yield* usage("Nothing to append.");
      return;
    }
    const n = yield* (yield* Client).append(a.id, text, {
      ifMatch: Option.getOrUndefined(a.ifMatch),
    });
    yield* outSaved(n, () => n.id);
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
    ifMatch,
  },
  Effect.fn(function* (a) {
    if (!a.old) {
      yield* usage("Nothing to replace: old is empty.");
      return;
    }
    const n = yield* (yield* Client).replace(
      a.id,
      [{ old: a.old, new: a.new, replace_all: a.all }],
      { ifMatch: Option.getOrUndefined(a.ifMatch) },
    );
    yield* outSaved(n, () => n.id);
  }, reported),
).pipe(Command.withDescription("Replace exact text in a note's body (all or none)"));

/** `text` as the person leaves it in $VISUAL or $EDITOR, in `file`. */
const inEditor = (file: string, text: string) => {
  const editor = process.env["VISUAL"] ?? process.env["EDITOR"] ?? defaultEditor(process.platform);
  return Effect.tryPromise({
    try: async () => {
      await Bun.write(file, text);
      const editing = Bun.spawn([...editor.split(" "), file], {
        // Its screen isn't the command's output: in `$(pad edit <id>)` it is drawn on stderr.
        stdio: ["inherit", process.stdout.isTTY ? "inherit" : 2, "inherit"],
      });
      return { code: await editing.exited, edited: await Bun.file(file).text() };
    },
    catch: (e) =>
      new ApiError({
        status: 1,
        message: `Couldn't open ${file} in ${editor} (${e instanceof Error ? e.message : String(e)}); note unchanged.`,
      }),
  }).pipe(
    Effect.filterOrFail(
      ({ code }) => code === 0,
      () => new ApiError({ status: 1, message: "Editor exited with an error; note unchanged." }),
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
    // A folder of its own, only this user's to read: a second edit of the note would write over the
    // text a refused one left there.
    const folder = yield* Effect.promise(() => mkdtemp(join(tmpdir(), "pad-edit-")));
    const file = join(folder, `${n.id}.md`);
    const removed = Effect.promise(() => removeFiles(folder, { recursive: true, force: true }));
    const body = yield* inEditor(file, n.body).pipe(Effect.onError(() => removed));
    if (body === n.body) {
      yield* removed;
      yield* outSaved(n, () => n.id);
      yield* tell("unchanged");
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
      Effect.mapError(
        (e) =>
          new ApiError({
            status: e.status,
            code: e.code,
            details: e.details,
            // The API's messages end without a full stop, and a sentence follows.
            message: `${e.code === "noteChanged" ? "The note changed while you were editing it." : e.message.replace(/\.?$/, ".")} Nothing was saved; your text is in ${file}: pad set ${n.id} --file ${file} puts it in place.`,
          }),
      ),
    );
    yield* removed;
    if (a.updateLinks) {
      const linked = !sameTitle(n.title, u.title)
        ? yield* c.renameLinks(u.id, n.title, { ifMatch: u.updated_at })
        : [];
      yield* outSaved(u, () => u.id, { ...u, updated_links: linked });
      yield* tellUpdatedLinks(linked.length);
      return;
    }
    yield* outSaved(u, () => u.id);
  }, reported),
).pipe(
  Command.withDescription(
    "Edit the body in $VISUAL or $EDITOR; refused, your text kept, if the note changes meanwhile",
  ),
);

/**
 * The new body from --body or --file (`-` for stdin); neither leaves it be. Stdin is read
 * only when asked: a metadata change in a `while read` loop, or under a harness whose stdin never
 * closes, must not take what is piped there as the body.
 */
const newBody = Effect.fn(function* (flag: Option.Option<string>, file: Option.Option<string>) {
  if (Option.isNone(file)) return Option.getOrUndefined(flag);
  return chomp(yield* readText(file.value === "-" ? undefined : file.value));
});

export const set = Command.make(
  "set",
  {
    id,
    body: Flag.String("body").pipe(
      Flag.withDescription('Its new body ("" empties it)'),
      Flag.optional,
    ),
    file: Flag.String("file").pipe(
      Flag.withDescription("A file whose text is its new body; - reads it from stdin"),
      Flag.optional,
    ),
    title,
    tag: many("tag", "Its tags, in place of the ones it has (repeatable)"),
    addTag: many("add-tag", "A tag to add to the ones it has (repeatable)"),
    removeTag: many("remove-tag", "A tag to take off (repeatable)"),
    clearTags: Flag.Boolean("clear-tags").pipe(
      Flag.withDescription("Take off every tag"),
      Flag.withDefault(false),
    ),
    parent,
    ifMatch,
    updateLinks,
  },
  Effect.fn(
    function* (a) {
      const editing = a.addTag.length > 0 || a.removeTag.length > 0;
      const body = yield* newBody(a.body, a.file);
      const hasTagChange = editing || a.clearTags || a.tag.length > 0;
      if (
        !hasTagChange &&
        body === undefined &&
        Option.isNone(a.title) &&
        Option.isNone(a.parent)
      ) {
        yield* usage(
          "Nothing to set: pass --body, --file (- for stdin), --title, a tag flag or --parent.",
        );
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
        yield* outSaved(n, () => line(n), { ...n, updated_links: linked });
        yield* tellUpdatedLinks(linked.length);
        return;
      }
      yield* outSaved(n, () => line(n));
    },
    keptApart("set"),
    reported,
  ),
).pipe(
  describedApart(
    "set",
    "Change a note's body (--body, or --file, - for stdin), title, tags or page (--parent), in one revision",
  ),
);

export const rm = Command.make(
  "rm",
  { ids, ifMatch },
  Effect.fn(function* (a) {
    const version = Option.getOrUndefined(a.ifMatch);
    if (version !== undefined && a.ids.length > 1)
      return yield* usage("--if-match is one note's version: remove that note by itself.");
    const client = yield* Client;
    return yield* doEach(a.ids, (note) =>
      Effect.as(client.delete(note, { ifMatch: version }), {
        data: { deleted: note, trash: true },
        line: `moved ${note} to the trash for ${TRASH_DAYS} days (pad trash restore ${note} brings it back)`,
      }),
    );
  }, reported),
).pipe(
  Command.withAlias("delete"),
  Command.withDescription(`Delete notes: to the trash for ${TRASH_DAYS} days (pad trash)`),
);
