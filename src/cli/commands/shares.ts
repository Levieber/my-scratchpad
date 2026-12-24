// Read-only links to notes, for people without the token.
import * as Command from "effect/cli/Command";
import * as Flag from "effect/cli/Flag";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import { id, tz } from "@/cli/flags";
import { out, reported, usage } from "@/cli/root";
import { Client } from "@/client/client";
import { deviceTimeZone } from "@/modules/properties/domain/properties";
import type { Share, ShareCandidate, SharePreview } from "@/shared/domain/domain";
import { hasLoggedSecret } from "@/shared/domain/pages";

const shareLine = (s: Share) =>
  `${s.url}  ${s.title}${s.via ? `  (with ${s.via})` : ""}` +
  (hasLoggedSecret(s.path) ? `  (older link: pad share ${s.note_id} --renew)` : "");

const candidateLines = (label: string, items: readonly ShareCandidate[]) =>
  items.map(
    (c) => `  ${label}: ${c.id}  ${c.title}  (${c.shared ? "already shared" : "not shared yet"})`,
  );

const previewLines = (p: SharePreview) =>
  [
    p.share ? p.share.url : "(not shared)",
    ...candidateLines("embeds", p.embedded),
    ...candidateLines("links", p.linked),
  ].join("\n");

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
    tz,
    preview: Flag.Boolean("preview").pipe(
      Flag.withDescription(
        "Show the note's link (if any) and what --embeds and --links would share, without sharing anything",
      ),
      Flag.withDefault(false),
    ),
    renew: Flag.Boolean("renew").pipe(
      Flag.withDescription("Give the link it has a new secret; the old link stops working"),
      Flag.withDefault(false),
    ),
  },
  Effect.fn(function* (a) {
    const client = yield* Client;
    if (a.renew) {
      if (a.preview || a.embeds || a.links) {
        yield* usage(
          "--renew goes alone: it changes the link the note has, and shares nothing more.",
        );
        return;
      }
      const renewed = yield* client.renewShare(a.id);
      yield* out(renewed, () => renewed.url);
      return;
    }
    const zone = Option.getOrUndefined(a.tz) || deviceTimeZone();
    if (a.preview) {
      const p = yield* client.sharePreview(a.id, zone);
      yield* out(p, () => previewLines(p));
      return;
    }
    const result = yield* client.share(a.id, {
      embeds: a.embeds,
      links: a.links,
      tz: zone,
    });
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
