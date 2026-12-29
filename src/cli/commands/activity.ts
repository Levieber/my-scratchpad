// The activity log: every write to the scratchpad, in sessions, and reviewing or undoing them.
import * as Argument from "effect/cli/Argument";
import * as Command from "effect/cli/Command";
import * as Flag from "effect/cli/Flag";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import { describedApart, keptApart } from "@/cli/apart";
import { author, caller, client as clientFlag, limit } from "@/cli/flags";
import { diffLines, writer } from "@/cli/format";
import { pad, out, outList, reported } from "@/cli/root";
import { Client } from "@/client/client";
import {
  type ActivityChange,
  type ActivityEntry,
  type ActivitySession,
  changeName,
  fieldsOf,
  type RevertResult,
  sessionsOf,
} from "@/modules/activity/domain/activity";

const formatEntry = (e: ActivityEntry) => {
  const rev = e.detail?.revision_id !== undefined ? `  rev ${e.detail.revision_id}` : "";
  const status = e.reviewed_at ? "  [reviewed]" : "";
  return `${String(e.id).padStart(6)}  ${e.created_at}  ${e.action}  ${e.target}  ${changeName(e)}${rev}${status}`;
};

const formatSession = ({ started_at, ended_at, entries, ...by }: ActivitySession) =>
  [
    `${writer(by)} · ${entries.length} ${entries.length === 1 ? "change" : "changes"} · ${
      started_at === ended_at ? ended_at : `${started_at} to ${ended_at}`
    }`,
    ...entries.map(formatEntry),
  ].join("\n");

const formatChange = (change: ActivityChange) =>
  [
    `${changeName(change.entry)}  (${writer(change.entry)}, ${change.entry.created_at})`,
    ...Object.entries(fieldsOf(change)).map(([field, { from, to }]) => `${field}: ${from} → ${to}`),
    ...(change.diff ? [diffLines(change.diff)] : []),
  ].join("\n");

const formatRevert = ({ reverted, needs_hand }: RevertResult) =>
  [
    ...reverted.map((e) => `reverted ${changeName(e)}`),
    ...needs_hand.map(
      (c) => `needs a hand: ${changeName(c.entry)}\n${c.message}\n${formatChange(c)}`,
    ),
  ].join("\n");

const entryIds = Argument.Int("id").pipe(
  Argument.withDescription("Ids of changes (from `pad activity`)"),
  Argument.atLeast(1),
);

export const activity = Command.make(
  "activity",
  {
    author,
    client: clientFlag,
    caller,
    since: Flag.String("since").pipe(
      Flag.withDescription("ISO date-time; entries at or after this time"),
      Flag.optional,
    ),
    target: Flag.String("target").pipe(
      Flag.withDescription("Only entries for this note or view id"),
      Flag.optional,
    ),
    reviewed: Flag.Boolean("reviewed").pipe(
      Flag.withDescription("Only reviewed entries"),
      Flag.withDefault(false),
    ),
    unreviewed: Flag.Boolean("unreviewed").pipe(
      Flag.withDescription("Only unreviewed entries"),
      Flag.withDefault(false),
    ),
    count: Flag.Boolean("count").pipe(
      Flag.withDescription("Only how many entries there are"),
      Flag.withDefault(false),
    ),
    limit,
    offset: Flag.Int("offset").pipe(Flag.withDescription("Skip this many entries"), Flag.optional),
  },
  Effect.fn(
    function* (a) {
      const client = yield* Client;
      const query = {
        author: Option.getOrUndefined(a.author),
        client: Option.getOrUndefined(a.client),
        caller: Option.getOrUndefined(a.caller),
        model: Option.getOrUndefined((yield* pad).model),
        since: Option.getOrUndefined(a.since),
        target: Option.getOrUndefined(a.target),
        reviewed: a.reviewed ? true : a.unreviewed ? false : undefined,
      };
      if (a.count) {
        const found = yield* client.activityCount(query);
        yield* out(found, () => `${found.count}`);
        return;
      }
      const entries = yield* client.activity({
        ...query,
        limit: Option.getOrUndefined(a.limit),
        offset: Option.getOrUndefined(a.offset),
      });
      const sessions = sessionsOf(entries);
      yield* outList(sessions, sessions.map(formatSession), "(no activity)", "\n\n");
    },
    keptApart("activity"),
    reported,
  ),
).pipe(
  describedApart(
    "activity",
    "List writes to the scratchpad in sessions (one author's from one place, no gap over 30 minutes), newest first",
  ),
  Command.withSubcommands([
    Command.make(
      "show",
      { id: Argument.Int("id") },
      Effect.fn(function* (a) {
        const change = yield* (yield* Client).activityChange(a.id);
        yield* out(change, () => formatChange(change));
      }, reported),
    ).pipe(Command.withDescription("What one change did")),
    Command.make(
      "review",
      { ids: entryIds },
      Effect.fn(function* (a) {
        const result = yield* (yield* Client).reviewActivity(a.ids);
        yield* out(result, () =>
          result.reviewed.map((e) => `reviewed ${changeName(e)}`).join("\n"),
        );
      }, reported),
    ).pipe(Command.withDescription("Mark changes reviewed")),
    Command.make(
      "revert",
      { ids: entryIds },
      Effect.fn(function* (a) {
        const result = yield* (yield* Client).revertActivity(a.ids);
        yield* out(result, () => formatRevert(result));
      }, reported),
    ).pipe(
      Command.withDescription(
        "Undo changes, newest first and as you; one changed again since is left for you to undo",
      ),
    ),
  ]),
);
