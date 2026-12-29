// Read-only links to notes, for people without the token.
import * as Command from "effect/cli/Command";
import * as Flag from "effect/cli/Flag";
import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import { id, tz } from "@/cli/flags";
import { out, pad, reported, usage } from "@/cli/root";
import { Client } from "@/client/client";
import { deviceTimeZone } from "@/modules/properties/domain/properties";
import { SHARE_ADDRESSES } from "@/modules/sharing/domain/share-address";
import { textHidden } from "@/modules/sharing/domain/text-hidden";
import type { Share, ShareCandidate, SharePreview } from "@/shared/domain/domain";

const shareLine = (s: Share) =>
  `${s.url}  ${s.title}${s.via ? `  (with ${s.via})` : ""}` +
  (s.address === null
    ? `  (older link: pad share ${s.note_id} --renew, or --address standard to keep it)`
    : "");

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

/** Says on stderr what a visitor sees no text of: links are stdout's, and --json has the field. */
const tellHidden = Effect.fn(function* ({ text_hidden = [] }: { text_hidden?: ShareCandidate[] }) {
  if (!text_hidden.length || (yield* pad).json) return;
  for (const { title } of text_hidden) yield* Console.error(`pad: ${textHidden(title)}`);
  yield* Console.error("pad: See what to check with: pad docs show sharing");
});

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
    address: Flag.Literals("address", SHARE_ADDRESSES).pipe(
      Flag.withDescription(
        "private (the default): hosts never see the link's secret; standard: chat apps show the note's title and first line, and hosts may log the link",
      ),
      Flag.optional,
    ),
    tz,
    preview: Flag.Boolean("preview").pipe(
      Flag.withDescription(
        "Show the note's link (if any) and what --embeds and --links would share, without sharing anything",
      ),
      Flag.withDefault(false),
    ),
    renew: Flag.Boolean("renew").pipe(
      Flag.withDescription(
        "Give the link it has a new secret, at --address or the one it has; the old link stops working",
      ),
      Flag.withDefault(false),
    ),
  },
  Effect.fn(function* (a) {
    const client = yield* Client;
    const address = Option.getOrUndefined(a.address);
    if (a.renew) {
      if (a.preview || a.embeds || a.links) {
        yield* usage(
          "--renew goes alone or with --address: it changes the link the note has, and shares nothing more.",
        );
        return;
      }
      const renewed = yield* client.renewShare(a.id, address);
      yield* out(renewed, () => renewed.url);
      return;
    }
    const zone = Option.getOrUndefined(a.tz) || deviceTimeZone();
    if (a.preview) {
      if (address) {
        yield* usage("--preview shares nothing, so it takes no --address.");
        return;
      }
      const p = yield* client.sharePreview(a.id, zone);
      yield* out(p, () => previewLines(p));
      yield* tellHidden(p);
      return;
    }
    const result = yield* client.share(a.id, {
      embeds: a.embeds,
      links: a.links,
      address,
      tz: zone,
    });
    // A note both linked and shown by a view is listed once.
    const members = new Map([...result.embedded, ...result.linked].map((s) => [s.note_id, s]));
    yield* out(result, () =>
      [result.share.url, ...[...members.values()].map((s) => `  ${shareLine(s)}`)].join("\n"),
    );
    yield* tellHidden(result);
  }, reported),
).pipe(
  Command.withDescription(
    "Make a read-only link to a note that anyone can open without the token (the same link if it has one)",
  ),
);

export const unshare = Command.make(
  "unshare",
  {
    id,
    along: Flag.Boolean("along").pipe(
      Flag.withDescription(
        "Keep the note's own link, and revoke only those it brought in with --embeds or --links",
      ),
      Flag.withDefault(false),
    ),
  },
  Effect.fn(function* (a) {
    const client = yield* Client;
    if (a.along) {
      yield* client.unshareAlong(a.id);
      yield* out({ unshared_along: a.id }, () => `unshared what was shared with ${a.id}`);
      return;
    }
    yield* client.unshare(a.id);
    yield* out({ unshared: a.id }, () => `unshared ${a.id}`);
  }, reported),
).pipe(
  Command.withDescription("Revoke a note's link, and those it brought in with --embeds or --links"),
);
