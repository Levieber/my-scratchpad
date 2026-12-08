// The activity log: every write to the scratchpad, newest first.
import * as Command from "effect/cli/Command";
import * as Flag from "effect/cli/Flag";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import { author, limit } from "@/cli/flags";
import { out, reported, usage } from "@/cli/root";
import { Client } from "@/client/client";
import type { ActivityEntry } from "@/shared/activity";

const formatEntry = (e: ActivityEntry) => {
  const rev = e.detail?.revision_id !== undefined ? `  rev ${e.detail.revision_id}` : "";
  const status = e.reviewed_at ? "  [reviewed]" : "";
  return `${String(e.id).padStart(6)}  ${e.created_at}  ${e.author}  ${e.action}  ${e.target}${rev}${status}`;
};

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
    limit,
    offset: Flag.Int("offset").pipe(Flag.withDescription("Skip this many entries"), Flag.optional),
  },
  Effect.fn(function* (a) {
    if (a.reviewed && a.unreviewed) {
      yield* usage("Pass either --reviewed or --unreviewed, not both.");
      return;
    }
    const entries = yield* (yield* Client).activity({
      author: Option.getOrUndefined(a.author),
      since: Option.getOrUndefined(a.since),
      target: Option.getOrUndefined(a.target),
      reviewed: a.reviewed ? true : a.unreviewed ? false : undefined,
      limit: Option.getOrUndefined(a.limit),
      offset: Option.getOrUndefined(a.offset),
    });
    yield* out(entries, () => entries.map(formatEntry).join("\n") || "(no activity)");
  }, reported),
).pipe(Command.withDescription("List writes to the scratchpad, newest first"));
