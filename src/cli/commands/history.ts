// A note's past: its revisions, how a property changed over them, what differs between two, and
// restoring an earlier one.
import * as Argument from "effect/cli/Argument";
import * as Command from "effect/cli/Command";
import * as Flag from "effect/cli/Flag";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import { describedApart, keptApart } from "@/cli/apart";
import { id, ifMatch, limit, tz } from "@/cli/flags";
import { diffLines, writer, line } from "@/cli/format";
import { outList, outSaved, reported, usage } from "@/cli/root";
import { Client } from "@/client/client";
import { revisionContent } from "@/modules/notes/domain/revisions";
import { HISTORY_ORDERS, isRise } from "@/modules/properties/domain/property-history";
import { deviceTimeZone } from "@/shared/domain/time-zone";

/** A delta with its sign said: `+200`, `+brl100.00`, `brl-5.00`. */
const signed = (delta: string) => (isRise(delta) ? `+${delta}` : delta);

const optional = (name: string, description: string) =>
  Flag.String(name).pipe(Flag.withDescription(description), Flag.optional);

export const history = Command.make(
  "history",
  {
    id,
    limit,
    property: optional("property", "Show how this property changed, not the revisions"),
    date: optional("date", "With --property: the property that dates a change"),
    since: optional("since", "With --property: YYYY-MM-DD, or a range such as this-year"),
    until: optional("until", "With --property: YYYY-MM-DD, or a range such as this-year"),
    author: optional("author", "With --property: only this author's changes"),
    order: Flag.Literals("order", HISTORY_ORDERS).pipe(
      Flag.withDescription("With --property: desc (newest first, the default) or asc"),
      Flag.optional,
    ),
    tz,
  },
  Effect.fn(function* (a) {
    const client = yield* Client;
    const property = Option.getOrUndefined(a.property);
    const filters = {
      date: Option.getOrUndefined(a.date),
      since: Option.getOrUndefined(a.since),
      until: Option.getOrUndefined(a.until),
      author: Option.getOrUndefined(a.author),
      order: Option.getOrUndefined(a.order),
      tz: Option.getOrUndefined(a.tz),
    };
    if (property === undefined) {
      const given = Object.entries(filters).find(([, value]) => value !== undefined);
      if (given) return yield* usage(`--${given[0]} needs --property.`);
      const revs = yield* client.revisions(a.id, { limit: Option.getOrUndefined(a.limit) });
      return yield* outList(
        revs,
        revs.map(
          (r) =>
            `${String(r.id).padStart(6)}  ${r.updated_at}  +${r.added} -${r.removed}  ${writer(r)}  ${r.title}`,
        ),
        "(no revisions)",
      );
    }
    const rows = yield* client.propertyHistory(a.id, property, {
      ...filters,
      limit: Option.getOrUndefined(a.limit),
      tz: filters.tz ?? deviceTimeZone(),
    });
    return yield* outList(
      rows,
      rows.map(
        (r) =>
          `${r.date}  ${r.value ?? "(cleared)"}${r.delta === null ? "" : `  (${signed(r.delta)})`}  ${r.author}`,
      ),
      "(no changes)",
    );
  }, reported),
).pipe(
  Command.withAlias("log"),
  Command.withDescription("List a note's revisions, or how a property changed (--property)"),
);

export const diff = Command.make(
  "diff",
  {
    id,
    from: Flag.Int("from").pipe(Flag.withDescription("Revision id"), Flag.optional),
    to: Flag.Int("to").pipe(Flag.withDescription("Revision id"), Flag.optional),
    since: Flag.String("since").pipe(Flag.withDescription("ISO time"), Flag.optional),
  },
  Effect.fn(
    function* (a) {
      const d = yield* (yield* Client).diff(a.id, {
        from: Option.getOrUndefined(a.from),
        to: Option.getOrUndefined(a.to),
        since: Option.getOrUndefined(a.since),
      });
      yield* outList(d, [diffLines(d)].filter(Boolean), "(no changes)");
    },
    keptApart("diff"),
    reported,
  ),
).pipe(describedApart("diff", "What changed (default: the latest change)"));

export const revert = Command.make(
  "revert",
  {
    id,
    rev: Argument.Int("rev").pipe(Argument.withDescription("Revision id (from `pad history`)")),
    ifMatch,
  },
  Effect.fn(function* (a) {
    const client = yield* Client;
    const rev = yield* client.revision(a.id, a.rev);
    const updated = yield* client.update(a.id, revisionContent(rev), {
      ifMatch: Option.getOrUndefined(a.ifMatch),
    });
    yield* outSaved(updated, () => line(updated));
  }, reported),
).pipe(
  Command.withDescription(
    "Restore a note's title, body and tags to an earlier revision (keeps its page)",
  ),
);
