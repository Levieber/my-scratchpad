// Moving notes in and out as a JSON archive (docs/export-format.md).
import * as Argument from "effect/cli/Argument";
import * as Command from "effect/cli/Command";
import * as Flag from "effect/cli/Flag";
import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import { author, parent, space, tag, tz } from "@/cli/flags";
import { count, t } from "@/cli/i18n";
import { out, readText, reported, usage } from "@/cli/root";
import { exportNotes, importFile } from "@/client/transfer";
import type { ImportResult, ImportTally } from "@/shared/archive";
import { plural } from "@/shared/i18n";
import { timeZoneFor } from "@/shared/query";

export const exportCmd = Command.make(
  "export",
  {
    file: Argument.String("file").pipe(Argument.optional),
    query: Flag.String("query").pipe(
      Flag.withAlias("q"),
      Flag.withDescription(t.cli.help.exportQuery),
      Flag.optional,
    ),
    tag,
    author,
    parent,
    space,
    tz,
    noHistory: Flag.Boolean("no-history").pipe(
      Flag.withDescription(t.cli.help.noHistory),
      Flag.withDefault(false),
    ),
    deleted: Flag.Boolean("deleted").pipe(
      Flag.withDescription(t.cli.help.deleted),
      Flag.withDefault(false),
    ),
  },
  Effect.fn(function* (a) {
    const exported = yield* exportNotes(
      {
        q: Option.getOrUndefined(a.query),
        tag: a.tag,
        author: Option.getOrUndefined(a.author),
        parent: Option.getOrUndefined(a.parent),
        space: Option.getOrUndefined(a.space),
        tz: Option.getOrUndefined(a.tz) || timeZoneFor(Option.getOrElse(a.query, () => "")),
      },
      { history: !a.noHistory, deleted: a.deleted },
    );
    // On stderr, so what goes to a pipe or a file is still only the JSON.
    if (exported.fallback) yield* Console.error(`pad: ${t.cli.olderServer}.`);
    const text = JSON.stringify(exported.data, null, 2) + "\n";
    const file = Option.filter(a.file, (f) => f !== "-");
    if (Option.isNone(file)) {
      yield* Effect.sync(() => {
        process.stdout.write(text);
      });
      return;
    }
    yield* Effect.promise(() => Bun.write(file.value, text));
    yield* out(
      { exported: exported.notes, file: file.value, history: exported.history },
      () =>
        plural(t, t.cli.exported, exported.notes).replace("{file}", () => file.value) +
        (exported.history ? t.cli.withHistory : ""),
    );
  }, reported),
).pipe(Command.withDescription(t.cli.help.export));

const counts = (tally: ImportTally) => t.cli.imported(count(tally.created), count(tally.skipped));

const tallied = (label: string, tally: ImportTally) =>
  tally.created || tally.skipped ? `\n${label}: ${counts(tally)}` : "";

const describe = (result: ImportResult) =>
  counts(result) +
  tallied(t.cli.tallies.views, result.views) +
  tallied(t.cli.tallies.pins, result.pins) +
  (result.activity ? tallied(t.cli.tallies.activity, result.activity) : "") +
  result.failed.map((f) => `\n${f.item}: ${f.message}`).join("") +
  (result.failed.length ? `\n${t.cli.failed(count(result.failed.length))}` : "");

export const importCmd = Command.make(
  "import",
  { file: Argument.String("file").pipe(Argument.optional) },
  Effect.fn(function* (a) {
    const file = Option.filter(a.file, (f) => f !== "-");
    if (Option.isNone(file) && process.stdin.isTTY) {
      yield* usage((d) => d.cli.importUsage);
      return;
    }
    const text = yield* readText(Option.getOrUndefined(file));
    const { result, fallback } = yield* importFile(text);
    if (fallback) yield* Console.error(`pad: ${t.cli.olderServer}.`);
    yield* out(result, () => describe(result));
    if (result.failed.length) process.exitCode = 1;
  }, reported),
).pipe(Command.withDescription(t.cli.help.import));
