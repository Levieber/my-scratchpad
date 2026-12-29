// The files of notes: sending one, seeing what there is, and saving one here.
import { basename, resolve } from "node:path";

import * as Argument from "effect/cli/Argument";
import * as Command from "effect/cli/Command";
import * as Flag from "effect/cli/Flag";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import { id, words } from "@/cli/flags";
import { fileLine, removedFileLine, size } from "@/cli/format";
import { bytesForStdout, systemWords, writeOut } from "@/cli/output";
import { out, outList, outSaved, outText, pad, reported, tell, usage } from "@/cli/root";
import { Client } from "@/client/client";
import { connectionLost, download, upload } from "@/client/files";
import { fileMarkdown, filesIn } from "@/modules/files/domain/files";

/**
 * From the name and the bytes, so running a command again after a cut goes on with the same file
 * and never makes a second one.
 */
const idFor = async (name: string, data: Blob) =>
  new Bun.CryptoHasher("sha256")
    .update(`${name}\n`)
    .update(await data.arrayBuffer())
    .digest("hex")
    .slice(0, 32);

const add = Command.make(
  "add",
  {
    paths: words("path"),
    note: Flag.String("note").pipe(
      Flag.withDescription("Add them at the end of this note (its id)"),
      Flag.optional,
    ),
    alt: Flag.String("alt").pipe(
      Flag.withDescription("What an image shows, in words, for who can't see it (one file)"),
      Flag.optional,
    ),
  },
  Effect.fn(function* (a) {
    const alt = Option.getOrUndefined(a.alt);
    if (!a.paths.length) return yield* usage("Usage: pad files add <path>... [--note <id>]");
    if (alt !== undefined && a.paths.length > 1)
      return yield* usage("--alt says what one image shows: add one file at a time with it.");
    const files = a.paths.map((path) => ({ path, name: basename(path), data: Bun.file(path) }));
    for (const { path, data } of files)
      if (!(yield* Effect.promise(() => data.exists()))) return yield* usage(`Can't read ${path}.`);
    const client = yield* Client;
    // Asked before anything is sent, so a wrong id leaves no files behind.
    if (Option.isSome(a.note)) yield* client.get(a.note.value);
    const sent = [];
    for (const { name, data } of files) {
      const file = yield* Effect.flatMap(
        Effect.promise(() => idFor(name, data)),
        (fileId) => upload(fileId, name, data),
      ).pipe(
        Effect.mapError((e) =>
          connectionLost(
            e,
            `${sent.length} of ${files.length} sent. Run it again to go on from there.`,
          ),
        ),
      );
      sent.push({ ...file, markdown: fileMarkdown(file, alt) });
    }
    const text = sent.map((file) => file.markdown).join("\n");
    if (Option.isNone(a.note)) return yield* out(sent, () => text);
    const saved = yield* client.append(a.note.value, text);
    return yield* outSaved(saved, () => text, { note: saved, files: sent });
  }, reported),
).pipe(
  Command.withDescription(
    "Upload files and print the markdown that shows each in a note; --note adds it to one",
  ),
);

const get = Command.make(
  "get",
  {
    id,
    to: Argument.String("path").pipe(
      Argument.withDescription("Where to save it, - for stdout; without it, here under its name"),
      Argument.optional,
    ),
  },
  Effect.fn(function* (a) {
    // As a note's markdown has it, or the id alone.
    const fileId = filesIn(a.id)[0] ?? a.id;
    const { files } = yield* (yield* Client).files();
    const name = files.find((f) => f.id === fileId)?.name ?? fileId;
    const to = Option.getOrElse(a.to, () => basename(name));
    // A name somebody else gave the file doesn't replace what is here; one typed does.
    if (Option.isNone(a.to) && (yield* Effect.promise(() => Bun.file(to).exists())))
      return yield* usage(`${to} is here already: say where to save it.`);
    const data = yield* Effect.mapError(download(fileId), (e) =>
      connectionLost(e, "nothing was saved. Run it again."),
    );
    if (to === "-") return yield* Effect.sync(() => writeOut(bytesForStdout(data)));
    yield* Effect.tryPromise({
      try: () => Bun.write(to, data),
      catch: (e) => usage(`Can't write ${to}: ${systemWords(e)}.`),
    });
    return yield* out(
      { id: fileId, name, file: resolve(to), bytes: data.byteLength },
      () => `saved ${to}`,
    );
  }, reported),
).pipe(Command.withDescription("Save a file here, by its id or its /api/files/ address"));

const rm = Command.make(
  "rm",
  { id },
  Effect.fn(function* (a) {
    const fileId = filesIn(a.id)[0] ?? a.id;
    yield* (yield* Client).deleteFile(fileId);
    yield* out({ deleted: fileId }, () => `deleted ${fileId} for good: no backup brings it back`);
  }, reported),
).pipe(
  Command.withDescription(
    "Delete a file no note uses for good, without waiting; no backup brings it back",
  ),
);

export const files = Command.make(
  "files",
  {
    note: Flag.String("note").pipe(
      Flag.withDescription("Only the files this note shows or links to (its id)"),
      Flag.optional,
    ),
    unused: Flag.Boolean("unused").pipe(
      Flag.withDescription("Only what nothing uses, and what was removed for it"),
      Flag.withDefault(false),
    ),
  },
  Effect.fn(function* (a) {
    const note = Option.getOrUndefined(a.note);
    const all = yield* (yield* Client).files({ note });
    const list = a.unused ? { ...all, files: all.files.filter((f) => f.remove_at) } : all;
    const { removed } = list;
    yield* outList(list, list.files.map(fileLine), "(no files)");
    if (a.unused && removed.length && !(yield* pad).json) {
      yield* tell("Removed, and kept for the backups:");
      yield* outText(removed.map(removedFileLine).join("\n"));
    }
    yield* tell(
      list.enabled
        ? `${size(list.used_bytes)} used of ${size(list.quota_bytes)}`
        : "(uploading is off: the server has no bucket for files)",
    );
  }, reported),
).pipe(
  Command.withDescription("List your files, newest first, or a note's with --note"),
  Command.withSubcommands([add, get, rm]),
);
