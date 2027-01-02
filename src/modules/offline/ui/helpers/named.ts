import type { NamedPages } from "@/modules/blocks/domain/forms";
import { sameTitle } from "@/modules/notes/domain/links";
import { deriveTitle } from "@/modules/notes/domain/title";
import type { Fields, Pending } from "@/modules/offline/ui/helpers/outbox";
import { pagesFirst } from "@/modules/offline/ui/helpers/send-order";
import type { LinkedNote } from "@/shared/domain/domain";

const titleOf = ({ title, body }: Fields) => title.trim() || deriveTitle(body);
const noteOf = ({ id, title }: LinkedNote): LinkedNote => ({ id, title });

/** Whether an edit that waits is to a note `target` names, by its id or by its title here. */
export const waitsNamed = (target: string, waiting: readonly Pending[]) =>
  waiting.some((p) => p.op === "save" && (p.id === target || sameTitle(titleOf(p.fields), target)));

/**
 * The notes `name` names as the server will answer once the outbox is sent, from what it answered
 * (`GET /api/notes/named`) and what waits. What is sent is updated by it, so the last sent of the
 * notes with a title is the latest, which a link opens.
 *
 * `sure` is false when the two don't settle it: an edit leaves a title alone, and the server
 * doesn't have the note under it. Renamed elsewhere, it keeps that name; in the trash, it comes back
 * with this one.
 */
export function namedOnceSent(
  name: string,
  { byId, byTitle, link }: NamedPages,
  waiting: readonly Pending[],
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
    if (!p.base || p.fields.title !== p.base.title) return [{ id, title, titled: here }];
    // A write of this note that got no answer may be what renamed it, and this one renames it back.
    if (here !== (there !== undefined) && (here || p.tried)) {
      sure = false;
      return [{ id, title, titled: here }];
    }
    return [{ id, title: there?.title ?? title, titled: there !== undefined }];
  });
  const elsewhere = (note: LinkedNote) => !entries.has(note.id);

  const sameId = (id: string) => kept.find((n) => n.id.toLowerCase() === id.toLowerCase());
  const mine = kept.find((n) => n.id === target) ?? sameId(byId?.id ?? target);
  const idNow = mine ? noteOf(mine) : byId && elsewhere(byId) ? byId : null;
  const titledHere = kept.filter((n) => n.titled).map(noteOf);
  const titledNow = [...byTitle.filter(elsewhere), ...titledHere];
  const latest = () => {
    if (idNow?.id === target) return idNow;
    if (titledHere.length) return titledHere.at(-1);
    if (link && elsewhere(link)) return link;
    // The one the server named is gone, and it doesn't say which of the others is the latest.
    return titledNow.length > 1 ? undefined : (titledNow[0] ?? null);
  };
  return { byId: idNow, byTitle: titledNow, link: latest(), sure };
}
