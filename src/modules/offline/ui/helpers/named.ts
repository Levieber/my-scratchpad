import type { NamedPages } from "@/modules/blocks/domain/forms";
import { sameTitle } from "@/modules/notes/domain/links";
import { deriveTitle } from "@/modules/notes/domain/title";
import type { Pending } from "@/modules/offline/ui/helpers/outbox";
import { pagesFirst } from "@/modules/offline/ui/helpers/send-order";
import type { LinkedNote } from "@/shared/domain/domain";

const noteOf = ({ id, title }: LinkedNote): LinkedNote => ({ id, title });

/**
 * The notes `name` names as the server will answer once the outbox is sent, from what it answered
 * (`GET /api/notes/named`) and what waits. What is sent is updated by it, so the last sent of the
 * notes with a title is the latest, which a link opens. `sure`: the answer is the server's now, not
 * one this device kept.
 */
export function namedOnceSent(
  name: string,
  { byId, byTitle, link }: NamedPages,
  waiting: readonly Pending[],
  sure: boolean,
): NamedPages {
  const target = name.trim();
  const entries = new Map(waiting.map((p) => [p.id, p]));
  const kept = pagesFirst(waiting).flatMap((id) => {
    const p = entries.get(id)!;
    // A note made here and left empty is never sent.
    if (p.op === "delete" || !(p.fields.title.trim() || p.fields.body.trim())) return [];
    const title = p.fields.title.trim() || deriveTitle(p.fields.body);
    // An edit that leaves the title alone leaves it as it is on the server, renamed there or not.
    const titled =
      sure && p.base?.title === p.fields.title
        ? byTitle.some((n) => n.id === id)
        : sameTitle(title, target);
    return [{ id, title, titled }];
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
  return { byId: idNow, byTitle: titledNow, link: latest() };
}
