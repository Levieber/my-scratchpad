// The activity log: every write to the scratchpad, in sessions, and reviewing or undoing them.
import * as Argument from "effect/cli/Argument";
import * as Command from "effect/cli/Command";
import * as Flag from "effect/cli/Flag";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import { author, limit } from "@/cli/flags";
import { diffLines } from "@/cli/format";
import { t } from "@/cli/i18n";
import { out, reported, usage } from "@/cli/root";
import { Client } from "@/client/client";
import {
  type ActivityChange,
  type ActivityEntry,
  type ActivitySession,
  changeName,
  fieldsOf,
  type RevertResult,
  SESSION_GAP_MS,
  sessionsOf,
} from "@/shared/activity";
import { plural } from "@/shared/i18n";

const named = (entry: ActivityEntry) => changeName(entry, t.activity);

const formatEntry = (e: ActivityEntry) => {
  const rev = e.detail?.revision_id !== undefined ? `  rev ${e.detail.revision_id}` : "";
  const status = e.reviewed_at ? `  ${t.cli.reviewed}` : "";
  return `${String(e.id).padStart(6)}  ${t.cli.date.stamp(e.created_at)}  ${e.action}  ${e.target}  ${named(e)}${rev}${status}`;
};

const formatSession = ({ author: by, started_at, ended_at, entries }: ActivitySession) =>
  [
    `${by} · ${plural(t, t.cli.changes, entries.length)} · ${
      started_at === ended_at
        ? t.cli.date.stamp(ended_at)
        : t.cli.sessionRange(t.cli.date.stamp(started_at), t.cli.date.stamp(ended_at))
    }`,
    ...entries.map(formatEntry),
  ].join("\n");

const formatChange = (change: ActivityChange) =>
  [
    `${named(change.entry)}  (${change.entry.author}, ${t.cli.date.stamp(change.entry.created_at)})`,
    ...Object.entries(fieldsOf(change, t.activity)).map(
      ([field, { from, to }]) => `${field}: ${from} → ${to}`,
    ),
    ...(change.diff ? [diffLines(change.diff)] : []),
  ].join("\n");

const formatRevert = ({ reverted, needs_hand }: RevertResult) =>
  [
    ...reverted.map((e) => t.cli.revertedChange(named(e))),
    ...needs_hand.map(
      (c) =>
        `${t.cli.needsHand(named(c.entry))}\n${t.activity.reasons[c.reason] ?? c.message}\n${formatChange(c)}`,
    ),
  ].join("\n");

const entryIds = Argument.Int("id").pipe(
  Argument.withDescription(t.cli.help.activityIds),
  Argument.atLeast(1),
);

export const activity = Command.make(
  "activity",
  {
    author,
    since: Flag.String("since").pipe(Flag.withDescription(t.cli.help.activitySince), Flag.optional),
    target: Flag.String("target").pipe(
      Flag.withDescription(t.cli.help.activityTarget),
      Flag.optional,
    ),
    reviewed: Flag.Boolean("reviewed").pipe(
      Flag.withDescription(t.cli.help.activityReviewed),
      Flag.withDefault(false),
    ),
    unreviewed: Flag.Boolean("unreviewed").pipe(
      Flag.withDescription(t.cli.help.activityUnreviewed),
      Flag.withDefault(false),
    ),
    count: Flag.Boolean("count").pipe(
      Flag.withDescription(t.cli.help.activityCount),
      Flag.withDefault(false),
    ),
    limit,
    offset: Flag.Int("offset").pipe(Flag.withDescription(t.cli.help.activityOffset), Flag.optional),
  },
  Effect.fn(function* (a) {
    if (a.reviewed && a.unreviewed) {
      yield* usage((d) => d.cli.reviewedOrNot);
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
    yield* out(sessions, () => sessions.map(formatSession).join("\n\n") || t.cli.noActivity);
  }, reported),
).pipe(
  Command.withDescription(t.cli.help.activity(SESSION_GAP_MS / 60_000)),
  Command.withSubcommands([
    Command.make(
      "show",
      { id: Argument.Int("id") },
      Effect.fn(function* (a) {
        const change = yield* (yield* Client).activityChange(a.id);
        yield* out(change, () => formatChange(change));
      }, reported),
    ).pipe(Command.withDescription(t.cli.help.activityShow)),
    Command.make(
      "review",
      { ids: entryIds },
      Effect.fn(function* (a) {
        const result = yield* (yield* Client).reviewActivity(a.ids);
        yield* out(result, () =>
          result.reviewed.map((e) => t.cli.reviewedChange(named(e))).join("\n"),
        );
      }, reported),
    ).pipe(Command.withDescription(t.cli.help.activityReview)),
    Command.make(
      "revert",
      { ids: entryIds },
      Effect.fn(function* (a) {
        const result = yield* (yield* Client).revertActivity(a.ids);
        yield* out(result, () => formatRevert(result));
      }, reported),
    ).pipe(Command.withDescription(t.cli.help.activityRevert)),
  ]),
);
