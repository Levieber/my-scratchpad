// What a name stands for: the one answer that links and forms act on, from the server, the outbox
// and what this device kept.
import {
  api,
  isRefusal,
  type Note,
  Offline,
  TimedOut,
  Unauthorized,
  Unsettled,
} from "@/app/ui/helpers/api";
import { keys, queryClient } from "@/app/ui/helpers/queries";
import type { NamedPages } from "@/modules/blocks/domain/forms";
import { sameTitle } from "@/modules/notes/domain/links";
import { cachedNote } from "@/modules/notes/ui/hooks/pages.hook";
import { namedOnceSent, waitsNamed } from "@/modules/offline/ui/helpers/named";
import { outbox, syncer } from "@/modules/offline/ui/helpers/storage";
import type { Outcome } from "@/modules/offline/ui/helpers/sync";
import { online } from "@/modules/offline/ui/hooks/online.hook";
import type { LinkedNote } from "@/shared/domain/domain";
import { NOTE_ID } from "@/shared/domain/ids";

/**
 * `doubt`: why this may not be so, as a failure to tell the person; null when the server said so now.
 * `whole`: every note with the title is there, as of the server's last answer about it; what the
 * lists read here hold may be some of them.
 */
export type Named = NamedPages & { doubt: unknown; whole: boolean };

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

/** Whether this device has read a note that `target` names. */
export const readAlready = (target: string) => isNamed(readHere(target));

/** `failure`: why the server itself didn't say it now. */
type Answer = { answer: NamedPages; from: "server" | "kept" | "lists"; failure: unknown };

async function ask(target: string): Promise<Answer> {
  try {
    const answer = await api.pagesNamed(target);
    if (online.get()) return { answer, from: "server", failure: null };
    // The service worker answers what the server said last, and a note may have got the title since.
    if (isNamed(answer)) return { answer, from: "kept", failure: new Offline() };
  } catch (e) {
    // What waits here is known without the server, which may be failing for the same reason it waits.
    const here = waitsNamed(target, outbox.all()) && !isRefusal(e) && !(e instanceof Unauthorized);
    // Nothing more is asked after no answer in time, which would wait as long again.
    if (here || (e instanceof TimedOut && isNamed(readHere(target))))
      return { answer: readHere(target), from: "lists", failure: e };
    if (!(e instanceof Offline)) throw e;
  }
  const here = readHere(target);
  const note = !isNamed(here) && NOTE_ID.test(target) ? await keptNote(target) : null;
  const answer = note ? { byId: note, byTitle: [], link: note } : here;
  return { answer, from: "lists", failure: new Offline() };
}

/** Whether a write that landed changes what `target` names, or a note the answer has. */
function bears({ sent, note }: Outcome, target: string, { byId, byTitle }: NamedPages) {
  const ids = new Set([sent.id, note?.id]);
  return (
    ids.has(target) ||
    (note !== null && sameTitle(note.title, target)) ||
    [byId, ...byTitle].some((n) => n && ids.has(n.id))
  );
}

/** The notes `name` names, as if what waits here were sent. */
export async function notesNamed(name: string): Promise<Named> {
  const target = name.trim();
  for (;;) {
    const landed: Outcome[] = [];
    const off = syncer.onSettled((outcome) => void landed.push(outcome));
    const { answer, from, failure } = await ask(target).finally(off);
    // It has left the outbox, and the answer may be from before it: each can ask again only once.
    if (landed.some((outcome) => bears(outcome, target, answer))) continue;
    const { sure, ...named } = namedOnceSent(target, answer, outbox.all(), from === "lists");
    const doubt = failure ?? (sure ? null : new Unsettled());
    return { ...named, doubt, whole: sure && from !== "lists" };
  }
}
