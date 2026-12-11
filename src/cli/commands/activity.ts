// The activity log: every write to the scratchpad, in sessions, and reviewing or undoing them.
import * as Argument from "effect/cli/Argument";
import * as Command from "effect/cli/Command";
import * as Flag from "effect/cli/Flag";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import { author, limit } from "@/cli/flags";
import { diffLines } from "@/cli/format";
import { out, reported, usage } from "@/cli/root";
import { Client } from "@/client/client";
import {
  type ActivityChange,
  type ActivityEntry,
  type ActivitySession,
  changeName,
  type RevertResult,
  sessionsOf,
} from "@/shared/activity";

const formatEntry = (e: ActivityEntry) => {
  const rev = e.detail?.revision_id !== undefined ? `  rev ${e.detail.revision_id}` : "";
  const status = e.reviewed_at ? "  [reviewed]" : "";
  return `${String(e.id).padStart(6)}  ${e.created_at}  ${e.action}  ${e.target}  ${changeName(e)}${rev}${status}`;
};

const formatSession = ({ author: by, started_at, ended_at, entries }: ActivitySession) =>
  [
    `${by} · ${entries.length} ${entries.length === 1 ? "change" : "changes"} · ${
      started_at === ended_at ? ended_at : `${started_at} to ${ended_at}`
    }`,
    ...entries.map(formatEntry),
  ].join("\n");

const page = (p: { id: string; title: string | null } | null) =>
  p ? (p.title ?? p.id) : "the top";

const formatChange = ({ entry, diff, move, view }: ActivityChange) => {
  return [
    `${changeName(entry)}  (${entry.author}, ${entry.created_at})`,
    ...(move ? [`from ${page(move.from)} to ${page(move.to)}`] : []),
    ...(view ? [`before: ${JSON.stringify(view.from)}`, `after:  ${JSON.stringify(view.to)}`] : []),
    ...(diff ? [diffLines(diff)] : []),
  ].join("\n");
};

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
  Effect.fn(function* (a) {
    if (a.reviewed && a.unreviewed) {
      yield* usage("Pass either --reviewed or --unreviewed, not both.");
      return;
    }
    const client = yield* Client;
    const query = {
      author: Option.getOrUndefined(a.author),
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
    yield* out(sessions, () => sessions.map(formatSession).join("\n\n") || "(no activity)");
  }, reported),
).pipe(
  Command.withDescription(
    "List writes to the scratchpad in sessions (one author's, no gap over 30 minutes), newest first",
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
