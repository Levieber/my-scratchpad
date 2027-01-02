// What a name stands for: the one answer that links and forms act on, from the server, the outbox
// and what this device kept.
import { api, isRefusal, type Note, Offline, TimedOut } from "@/app/ui/helpers/api";
import { keys, queryClient } from "@/app/ui/helpers/queries";
import type { NamedPages } from "@/modules/blocks/domain/forms";
import { sameTitle } from "@/modules/notes/domain/links";
import { cachedNote } from "@/modules/notes/ui/hooks/pages.hook";
import { namedOnceSent } from "@/modules/offline/ui/helpers/named";
import { outbox, syncer } from "@/modules/offline/ui/helpers/storage";
import { online } from "@/modules/offline/ui/hooks/online.hook";
import type { LinkedNote } from "@/shared/domain/domain";
import { NOTE_ID } from "@/shared/domain/ids";

/** `sure`: the server said so now. Without it, naming no note means only that none is known here. */
export type Named = NamedPages & { sure: boolean };

/** The notes titled `target` in the lists this device has read, the latest first. */
function titledHere(target: string): LinkedNote[] {
  const titled = queryClient
    .getQueriesData<Note[]>({ queryKey: [...keys.notes, "list"] })
    .flatMap(([, list]) => list ?? [])
    .filter((n) => sameTitle(n.title, target));
  // The lists are in orders of their own, and a title names the latest note with it.
  const latest = titled.toSorted((a, b) => b.updated_at.localeCompare(a.updated_at));
  return [...new Map(latest.map(({ id, title }) => [id, { id, title }])).values()];
}

/** The note with this id that the service worker kept: one read on another day is in no list. */
async function keptNote(target: string): Promise<LinkedNote | null> {
  try {
    return await api.get(target);
  } catch (e) {
    if (e instanceof Offline || isRefusal(e)) return null;
    throw e;
  }
}

const isNamed = ({ byId, byTitle }: NamedPages) => byId !== null || byTitle.length > 0;

/** What the lists and notes this device has read say, with no server to ask. */
function readHere(target: string): NamedPages {
  const byTitle = titledHere(target);
  const byId = (NOTE_ID.test(target) ? cachedNote(target) : undefined) ?? null;
  return { byId, byTitle, link: byId ?? byTitle[0] ?? null };
}

async function ask(target: string): Promise<Named> {
  let kept: NamedPages | undefined;
  try {
    const answer = await api.pagesNamed(target);
    if (online.get()) return { ...answer, sure: true };
    // The service worker answers what the server said last, and a note may have got the title since.
    if (isNamed(answer)) kept = answer;
  } catch (e) {
    // Nothing more is asked after no answer in time, which would wait as long again.
    if (e instanceof TimedOut) {
      const here = namedOnceSent(target, readHere(target), outbox.all(), false);
      if (!isNamed(here)) throw e;
      return { ...here, sure: false };
    }
    if (!(e instanceof Offline)) throw e;
  }
  kept ??= readHere(target);
  if (!isNamed(kept) && NOTE_ID.test(target)) {
    const note = await keptNote(target);
    if (note) kept = { byId: note, byTitle: [], link: note };
  }
  return { ...kept, sure: false };
}

let landed = 0;
syncer.onSettled(() => landed++);

/** The notes `name` names, as if what waits here were sent. */
export async function notesNamed(name: string): Promise<Named> {
  const target = name.trim();
  for (;;) {
    const before = landed;
    const { sure, ...answer } = await ask(target);
    // What landed meanwhile has left the outbox, and the answer may be from before it.
    if (landed === before) return { ...namedOnceSent(target, answer, outbox.all(), sure), sure };
  }
}
