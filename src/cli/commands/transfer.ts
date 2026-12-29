// Moving notes in and out as an archive: JSON, or a tar that holds their files too
// (contracts/export-format.md).
import { type FileHandle, open, rename, rm } from "node:fs/promises";

import * as Argument from "effect/cli/Argument";
import * as Command from "effect/cli/Command";
import * as Flag from "effect/cli/Flag";
import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import { author, caller, client, parent, space, tag, tz } from "@/cli/flags";
import { jsonForStdout, systemWords, writeOut } from "@/cli/output";
import { pad, out, reported, usage } from "@/cli/root";
import { Client } from "@/client/client";
import { exportWithFiles, importFile } from "@/client/transfer";
import type { ImportResult, ImportTally } from "@/modules/data/domain/archive";
import { archiveText } from "@/modules/data/domain/archive-files";
import { timeZoneFor } from "@/modules/search/domain/query";

const cantWrite = (path: string, error: unknown) =>
  usage(`Can't write ${path}: ${systemWords(error)}.`);

/** A write may take only a part of what it is given. */
const writeAll = async (file: FileHandle, bytes: Uint8Array) => {
  for (let at = 0; at < bytes.length;) at += (await file.write(bytes, at)).bytesWritten;
};

export const exportCmd = Command.make(
  "export",
  {
    file: Argument.String("file").pipe(Argument.optional),
    query: Flag.String("query").pipe(
      Flag.withAlias("q"),
      Flag.withDescription("Full-text search and operators, as `pad ls` takes"),
      Flag.optional,
    ),
    tag,
    author,
    client,
    caller,
    parent,
    space,
    tz,
    noHistory: Flag.Boolean("no-history").pipe(
      Flag.withDescription("Leave each note's revisions out (a smaller file)"),
      Flag.withDefault(false),
    ),
    deleted: Flag.Boolean("deleted").pipe(
      Flag.withDescription("Include the notes and views in the trash (`pad trash`)"),
      Flag.withDefault(false),
    ),
  },
  Effect.fn(function* (a) {
    const history = !a.noHistory;
    const archive = yield* (yield* Client).exportArchive(
      {
        q: Option.getOrUndefined(a.query),
        tag: a.tag,
        author: Option.getOrUndefined(a.author),
        client: Option.getOrUndefined(a.client),
        caller: Option.getOrUndefined(a.caller),
        model: Option.getOrUndefined((yield* pad).model),
        parent: Option.getOrUndefined(a.parent),
        space: Option.getOrUndefined(a.space),
        tz: Option.getOrUndefined(a.tz) || timeZoneFor(Option.getOrElse(a.query, () => "")),
      },
      history,
      a.deleted,
    );
    const text = archiveText(archive);
    const file = Option.filter(a.file, (f) => f !== "-");
    if (Option.isNone(file)) {
      yield* Effect.sync(() => {
        writeOut(jsonForStdout(text));
      });
      return;
    }
    // An older server's archive lists none.
    const files = archive.files ?? [];
    const withFiles = file.value.toLowerCase().endsWith(".tar");
    const leftOut: string[] = [];
    if (withFiles) {
      // Beside it until whole, so an export that stops half way doesn't replace a good one.
      const part = `${file.value}.part`;
      const save = <A>(act: () => Promise<A>) =>
        Effect.tryPromise({ try: act, catch: (e) => cantWrite(file.value, e) });
      const sink = yield* save(() => open(part, "w"));
      yield* exportWithFiles({ ...archive, files }, async (piece) => {
        const bytes = new Uint8Array(await piece.arrayBuffer());
        await writeAll(sink, bytes).catch((e) => Promise.reject(cantWrite(file.value, e)));
      }).pipe(
        Effect.tap((names) => Effect.sync(() => void leftOut.push(...names))),
        // Closed before it is moved or removed: Windows does neither to a file that is open. A disk
        // on a network may refuse the last bytes only here.
        Effect.andThen(save(() => sink.close())),
        Effect.andThen(save(() => rename(part, file.value))),
        Effect.tapError(() =>
          Effect.promise(async () => {
            await sink.close().catch(() => undefined);
            await rm(part, { force: true });
          }),
        ),
      );
    } else {
      yield* Effect.tryPromise({
        try: () => Bun.write(file.value, text),
        catch: (e) => cantWrite(file.value, e),
      });
      if (files.length)
        yield* Console.error(
          `pad: ${files.length === 1 ? "1 file is" : `${files.length} files are`} listed and not included: export to a name ending in .tar to take them along.`,
        );
    }
    const included = withFiles ? files.length - leftOut.length : 0;
    yield* out(
      {
        exported: archive.notes.length,
        file: file.value,
        history,
        ...(withFiles && { files: included, left_out: leftOut }),
      },
      () =>
        `exported ${archive.notes.length} notes to ${file.value}` +
        (history ? " with their history" : "") +
        (withFiles ? `, and ${included} ${included === 1 ? "file" : "files"}` : ""),
    );
    if (leftOut.length) {
      yield* Console.error(`pad: the server couldn't read ${leftOut.join(", ")}: left out`);
      process.exitCode = 1;
    }
  }, reported),
).pipe(
  Command.withDescription(
    "Write notes, their history, views and pins as a JSON archive (stdout or file); to a file named .tar, with the files they hold",
  ),
);

const tally = (label: string, t: ImportTally) =>
  t.created || t.skipped ? `\n${label}: created ${t.created}, skipped ${t.skipped} existing` : "";

const describe = (result: ImportResult) =>
  `created ${result.created}, skipped ${result.skipped} existing` +
  tally("views", result.views) +
  tally("pins", result.pins) +
  (result.files ? tally("files", result.files) : "") +
  (result.activity ? tally("activity", result.activity) : "") +
  result.failed.map((f) => `\n${f.item}: ${f.message}`).join("") +
  (result.failed.length ? `\nfailed ${result.failed.length}` : "");

export const importCmd = Command.make(
  "import",
  { file: Argument.String("file").pipe(Argument.optional) },
  Effect.fn(function* (a) {
    const file = Option.filter(a.file, (f) => f !== "-");
    if (Option.isNone(file) && process.stdin.isTTY) {
      yield* usage("Usage: pad import <file>, or pipe one on stdin.");
      return;
    }
    const input = yield* Effect.tryPromise({
      // A file is read piece by piece, which a pipe can't be.
      try: async () => {
        if (Option.isNone(file)) return new Blob([await Bun.stdin.bytes()]);
        const found = Bun.file(file.value);
        if (!(await found.exists())) throw new Error("no such file");
        return found;
      },
      catch: () => usage(`Can't read ${Option.getOrElse(file, () => "stdin")}.`),
    });
    const result = yield* importFile(input);
    yield* out(result, () => describe(result));
    if (result.failed.length) process.exitCode = 1;
  }, reported),
).pipe(
  Command.withDescription(
    "Import a `pad export` archive or a downloaded backup (file or stdin); notes that exist are left as they are",
  ),
);
