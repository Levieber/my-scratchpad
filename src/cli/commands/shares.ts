// Read-only links to notes, for people without the token.
import * as Command from "effect/cli/Command";
import * as Flag from "effect/cli/Flag";
import * as Effect from "effect/Effect";

import { id } from "@/cli/flags";
import { out, reported } from "@/cli/root";
import { Client } from "@/client/client";
import type { Share } from "@/shared/domain";

const shareLine = (s: Share) => `${s.url}  ${s.title}${s.via ? `  (with ${s.via})` : ""}`;

export const shares = Command.make(
  "shares",
  {},
  Effect.fn(function* () {
    const all = yield* (yield* Client).shares();
    yield* out(all, () => all.map(shareLine).join("\n") || "(no shared notes)");
  }, reported),
).pipe(Command.withDescription("List the notes shared by link"));

export const share = Command.make(
  "share",
  {
    id,
    embeds: Flag.Boolean("embeds").pipe(
      Flag.withDescription("Also share the notes its embedded views show"),
      Flag.withDefault(false),
    ),
    links: Flag.Boolean("links").pipe(
      Flag.withDescription("Also share the notes it links to with [[…]]"),
      Flag.withDefault(false),
    ),
  },
  Effect.fn(function* (a) {
    const result = yield* (yield* Client).share(a.id, { embeds: a.embeds, links: a.links });
    // A note both linked and shown by a view is listed once.
    const members = new Map([...result.embedded, ...result.linked].map((s) => [s.note_id, s]));
    yield* out(result, () =>
      [result.share.url, ...[...members.values()].map((s) => `  ${shareLine(s)}`)].join("\n"),
    );
  }, reported),
).pipe(
  Command.withDescription(
    "Make a read-only link to a note that anyone can open without the token (the same link if it has one)",
  ),
);

export const unshare = Command.make(
  "unshare",
  { id },
  Effect.fn(function* (a) {
    yield* (yield* Client).unshare(a.id);
    yield* out({ unshared: a.id }, () => `unshared ${a.id}`);
  }, reported),
).pipe(
  Command.withDescription("Revoke a note's link, and those it brought in with --embeds or --links"),
);
