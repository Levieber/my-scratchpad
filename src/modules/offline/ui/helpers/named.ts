import type { NamedPages } from "@/modules/blocks/domain/forms";
import { sameTitle } from "@/modules/notes/domain/links";
import { deriveTitle } from "@/modules/notes/domain/title";
import { contentKey, type Fields, type Pending } from "@/modules/offline/ui/helpers/outbox";
import { pagesFirst } from "@/modules/offline/ui/helpers/send-order";
import type { LinkedNote } from "@/shared/domain/domain";

const titleOf = ({ title, body }: Fields) => title.trim() || deriveTitle(body);
const noteOf = ({ id, title }: LinkedNote): LinkedNote => ({ id, title });

/**
 * What sending this edit does to its note's place among those of one title: makes it the latest,
 * or, as it changes nothing, leaves it where it is. Unknown when a write that got no answer may
 * have arrived: with the same text, or with another that this one takes back.
 */
function placeOf(
  { fields, base, tried }: Extract<Pending, { op: "save" }>,
  there: boolean,
): "latest" | "same" | "unknown" {
  const arrived = tried?.includes(contentKey(fields)) ?? false;
  // The server has a note made here only if its create arrived.
  if (!base) return there && arrived ? "same" : "latest";
  const changes =
    contentKey(fields) !== contentKey(base) ||
    (fields.parent_id ?? null) !== (base.parent_id ?? null);
  if (arrived || (tried && !changes)) return "unknown";
  return changes ? "latest" : "same";
}

/** Whether an edit that waits is to a note `target` names, by its id or by its title here. */
export const waitsNamed = (target: string, waiting: readonly Pending[]) =>
  waiting.some((p) => p.op === "save" && (p.id === target || sameTitle(titleOf(p.fields), target)));

/**
 * The notes `name` names as the server will answer once the outbox is sent, from what it answered
 * (`GET /api/notes/named`) and what waits. A note that an edit changes is updated by it, so the last
 * sent of those with a title is the latest, which a link opens.
 *
 * `ordered`: `byTitle` is the latest first, as the lists here give it and the server doesn't.
 *
 * `sure` is false when the two don't settle it: an edit leaves a title alone, and the server
 * doesn't have the note under it. Renamed elsewhere, it keeps that name; in the trash, it comes back
 * with this one.
 */
export function namedOnceSent(
  name: string,
  { byId, byTitle, link }: NamedPages,
  waiting: readonly Pending[],
  ordered = false,
): NamedPages & { sure: boolean } {
  const target = name.trim();
  // A note made here and left empty is never sent: where an earlier text of it arrived, that stays.
  const sent = waiting.filter(
    (p) => p.op === "delete" || p.base || p.fields.title.trim() || p.fields.body.trim(),
  );
  const entries = new Map(sent.map((p) => [p.id, p]));
  let sure = true;
  const kept = pagesFirst(sent).flatMap((id) => {
    const p = entries.get(id)!;
    if (p.op === "delete") return [];
    const title = titleOf(p.fields);
    const here = sameTitle(title, target);
    const there = byTitle.find((n) => n.id === id);
    const place = placeOf(p, there !== undefined);
    if (!p.base || p.fields.title !== p.base.title) return [{ id, title, titled: here, place }];
    // A write of this note that got no answer may be what renamed it, and this one renames it back.
    if (here !== (there !== undefined) && (here || p.tried)) {
      sure = false;
      return [{ id, title, titled: here, place }];
    }
    return [{ id, title: there?.title ?? title, titled: there !== undefined, place }];
  });
  const elsewhere = (note: LinkedNote) => !entries.has(note.id);

  const sameId = (id: string) => kept.find((n) => n.id.toLowerCase() === id.toLowerCase());
  const mine = kept.find((n) => n.id === target) ?? sameId(byId?.id ?? target);
  const idNow = mine ? noteOf(mine) : byId && elsewhere(byId) ? byId : null;
  const titledHere = kept.filter((n) => n.titled);
  const titledNow = [...byTitle.filter(elsewhere), ...titledHere.map(noteOf)];
  const latest = () => {
    if (idNow?.id === target) return idNow;
    const last = titledHere.findLastIndex((n) => n.place === "latest");
    const unknown = titledHere.slice(last + 1).filter((n) => n.place === "unknown");
    if (!unknown.length && last >= 0) return noteOf(titledHere[last]!);
    const isNow = (n: LinkedNote) => titledNow.some(({ id }) => id === n.id);
    const first = link && isNow(link) ? link : ordered ? byTitle.find(isNow) : undefined;
    const named = titledNow.find((n) => n.id === first?.id);
    // The latest on the server stays so, whether an edit of it changes it or not.
    const settled = unknown.every((n) => n.id === first?.id) && last < 0;
    if (named && settled) return named;
    // The one the server named is gone or may be older by then, and which of the others is the
    // latest isn't known.
    return titledNow.length > 1 ? undefined : (titledNow[0] ?? null);
  };
  return { byId: idNow, byTitle: titledNow, link: latest(), sure };
}
