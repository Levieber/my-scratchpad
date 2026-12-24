// Which notes link to a note (backlinks) and which notes it links to.
import * as Command from "effect/cli/Command";
import * as Effect from "effect/Effect";

import { id } from "@/cli/flags";
import { out, reported } from "@/cli/root";
import { Client } from "@/client/client";
import type { Note, ResolvedLink } from "@/shared/domain/domain";

const linkLine = (l: ResolvedLink) => {
  const ref = l.text === l.target ? `[[${l.target}]]` : `[[${l.target}|${l.text}]]`;
  const dest = l.note ? `${l.note.id}  ${l.note.title}` : "no note yet";
  return `  ${ref} → ${dest}`;
};

const formatLinks = (backlinks: readonly Note[], outgoing: readonly ResolvedLink[]) =>
  [
    "Linked from:",
    ...(backlinks.length ? backlinks.map((n) => `  ${n.id}  ${n.title}`) : ["  (none)"]),
    "Links:",
    ...(outgoing.length ? outgoing.map(linkLine) : ["  (none)"]),
  ].join("\n");

export const links = Command.make(
  "links",
  { id },
  Effect.fn(function* (a) {
    const client = yield* Client;
    const result = yield* Effect.all(
      { backlinks: client.backlinks(a.id), links: client.links(a.id) },
      { concurrency: 2 },
    );
    yield* out(result, () => formatLinks(result.backlinks, result.links));
  }, reported),
).pipe(
  Command.withDescription(
    "Show which notes link to a note (backlinks) and which notes it links to",
  ),
);
