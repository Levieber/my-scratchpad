// A note's past: its revisions, what changed between them, and restoring an earlier one.
import * as Argument from "effect/cli/Argument";
import * as Command from "effect/cli/Command";
import * as Flag from "effect/cli/Flag";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import { id, ifMatch, limit } from "@/cli/flags";
import { diffLines, line } from "@/cli/format";
import { count, t } from "@/cli/i18n";
import { out, reported } from "@/cli/root";
import { Client } from "@/client/client";
import { revisionContent } from "@/shared/revisions";

export const history = Command.make(
  "history",
  { id, limit },
  Effect.fn(function* (a) {
    const revs = yield* (yield* Client).revisions(a.id, { limit: Option.getOrUndefined(a.limit) });
    yield* out(revs, () =>
      revs
        .map(
          (r) =>
            `${String(r.id).padStart(6)}  ${t.cli.date.stamp(r.updated_at)}  +${count(r.added)} -${count(r.removed)}  ${r.author}  ${r.title}`,
        )
        .join("\n"),
    );
  }, reported),
).pipe(Command.withAlias("log"), Command.withDescription(t.cli.help.history));

export const diff = Command.make(
  "diff",
  {
    id,
    from: Flag.Int("from").pipe(Flag.withDescription(t.cli.help.revisionId), Flag.optional),
    to: Flag.Int("to").pipe(Flag.withDescription(t.cli.help.revisionId), Flag.optional),
    since: Flag.String("since").pipe(Flag.withDescription(t.cli.help.isoTime), Flag.optional),
  },
  Effect.fn(function* (a) {
    const d = yield* (yield* Client).diff(a.id, {
      from: Option.getOrUndefined(a.from),
      to: Option.getOrUndefined(a.to),
      since: Option.getOrUndefined(a.since),
    });
    yield* out(d, () => diffLines(d) || t.cli.noChanges);
  }, reported),
).pipe(Command.withDescription(t.cli.help.diff));

export const revert = Command.make(
  "revert",
  {
    id,
    rev: Argument.Int("rev").pipe(Argument.withDescription(t.cli.help.revertRev)),
    ifMatch,
  },
  Effect.fn(function* (a) {
    const client = yield* Client;
    const rev = yield* client.revision(a.id, a.rev);
    const updated = yield* client.update(a.id, revisionContent(rev), {
      ifMatch: Option.getOrUndefined(a.ifMatch),
    });
    yield* out(updated, () => line(updated));
  }, reported),
).pipe(Command.withDescription(t.cli.help.revert));
