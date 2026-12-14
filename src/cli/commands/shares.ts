// Read-only links to notes, for people without the token.
import * as Command from "effect/cli/Command";
import * as Flag from "effect/cli/Flag";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import { id, tz } from "@/cli/flags";
import { t } from "@/cli/i18n";
import { out, reported } from "@/cli/root";
import { Client } from "@/client/client";
import type { Share, ShareCandidate, SharePreview } from "@/shared/domain";
import { deviceTimeZone } from "@/shared/properties";

const shareLine = (s: Share) => `${s.url}  ${s.title}${s.via ? `  ${t.cli.with(s.via)}` : ""}`;

const candidateLines = (label: string, items: readonly ShareCandidate[]) =>
  items.map(
    (c) =>
      `  ${label}: ${c.id}  ${c.title}  (${c.shared ? t.cli.alreadyShared : t.cli.notSharedYet})`,
  );

const previewLines = (p: SharePreview) =>
  [
    p.share ? p.share.url : t.cli.notShared,
    ...candidateLines(t.cli.embeds, p.embedded),
    ...candidateLines(t.cli.links, p.linked),
  ].join("\n");

export const shares = Command.make(
  "shares",
  {},
  Effect.fn(function* () {
    const all = yield* (yield* Client).shares();
    yield* out(all, () => all.map(shareLine).join("\n") || t.cli.noShares);
  }, reported),
).pipe(Command.withDescription(t.cli.help.shares));

export const share = Command.make(
  "share",
  {
    id,
    embeds: Flag.Boolean("embeds").pipe(
      Flag.withDescription(t.cli.help.shareEmbeds),
      Flag.withDefault(false),
    ),
    links: Flag.Boolean("links").pipe(
      Flag.withDescription(t.cli.help.shareLinks),
      Flag.withDefault(false),
    ),
    tz,
    preview: Flag.Boolean("preview").pipe(
      Flag.withDescription(t.cli.help.sharePreview),
      Flag.withDefault(false),
    ),
  },
  Effect.fn(function* (a) {
    const client = yield* Client;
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
).pipe(Command.withDescription(t.cli.help.share));

export const unshare = Command.make(
  "unshare",
  { id },
  Effect.fn(function* (a) {
    yield* (yield* Client).unshare(a.id);
    yield* out({ unshared: a.id }, () => t.cli.unsharedNote(a.id));
  }, reported),
).pipe(Command.withDescription(t.cli.help.unshare));
