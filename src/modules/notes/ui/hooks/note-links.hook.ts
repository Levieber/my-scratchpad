// The links in a note: which name a note, and opening the one a link names.
import { skipToken, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";

import {
  api,
  isRefusal,
  type Note,
  Offline,
  type ResolvedLink,
  TimedOut,
  unlessGone,
} from "@/app/ui/helpers/api";
import { handle } from "@/app/ui/helpers/failures";
import { keys, POLL_MS, queryClient } from "@/app/ui/helpers/queries";
import { newNote } from "@/app/ui/hooks/focus";
import { stillHere } from "@/app/ui/hooks/route.hook";
import { reportStep } from "@/modules/docs/ui/helpers/onboarding";
import { openNote } from "@/modules/editor/ui/hooks/editor.hook";
import { noteLinked, sameTitle } from "@/modules/notes/domain/links";
import { cachedNote } from "@/modules/notes/ui/hooks/pages.hook";
import { online } from "@/modules/offline/ui/hooks/online.hook";
import { useOnServer } from "@/modules/offline/ui/hooks/pending.hook";
import type { LinkedNote } from "@/shared/domain/domain";
import { NOTE_ID } from "@/shared/domain/ids";
import { ruled } from "@/shared/domain/rules";
import { wordRule } from "@/shared/i18n";
import { dictionary } from "@/shared/ui/helpers/lang";
import { Store } from "@/shared/ui/helpers/store";
import { useStore } from "@/shared/ui/hooks/store.hook";

const EMPTY: never[] = [];

/** The latest note titled `target` in the lists this device has read. */
function titledHere(target: string): LinkedNote | null {
  const titled = queryClient
    .getQueriesData<Note[]>({ queryKey: [...keys.notes, "list"] })
    .flatMap(([, list]) => list ?? [])
    .filter((n) => sameTitle(n.title, target));
  // The lists are in orders of their own, and a title names the latest note with it.
  return titled.toSorted((a, b) => b.updated_at.localeCompare(a.updated_at))[0] ?? null;
}

const openedHere = (target: string) =>
  (NOTE_ID.test(target) ? cachedNote(target) : undefined) ?? null;

/** The note with this id that the service worker kept: one read on another day is in no list. */
async function keptNote(target: string): Promise<LinkedNote | null> {
  if (!NOTE_ID.test(target)) return null;
  try {
    return await api.get(target);
  } catch (e) {
    if (e instanceof Offline || isRefusal(e)) return null;
    throw e;
  }
}

/** The note a link to `target` opens among those this device has read: what there is to go by offline. */
const linkedOffline = async (target: string) =>
  openedHere(target) ?? (await keptNote(target)) ?? titledHere(target);

/** The note `[[target]]` opens, as the server says. */
async function resolveLink(target: string) {
  try {
    const note = noteLinked(target, await api.pagesNamed(target));
    // Offline, the service worker answers what the server said last, and a note may have got the
    // title since.
    return note ?? (online.get() ? null : await linkedOffline(target));
  } catch (e) {
    if (e instanceof Offline) return linkedOffline(target);
    // No answer in time isn't "no such note", so without one here nothing is started. Nothing more
    // is asked either, which would wait as long again.
    const here = e instanceof TimedOut ? (openedHere(target) ?? titledHere(target)) : null;
    if (here) return here;
    throw e;
  }
}

const follow = (id: string) => {
  void reportStep("link");
  return openNote(id);
};

/** The link being followed: the last one clicked, until it is answered. */
const following = new Store<{ link: string; here: () => boolean } | null>(null);

/**
 * The id of the link being followed, while the note it was clicked in is open: a link in the same
 * place of the next note has the same id.
 */
export function useWaitingLink() {
  const asked = useStore(following);
  return asked?.here() ? asked.link : null;
}

/**
 * Follows a link to a note; one to a title nobody has yet starts that note. An answer that comes
 * after the person went elsewhere, or clicked another link, does nothing.
 */
async function openLink(target: string, link: string) {
  const asked = { link, here: stillHere() };
  const wanted = () => asked.here() && following.get() === asked;
  following.set(asked);
  try {
    const note = await resolveLink(target);
    if (!wanted()) return;
    if (note === "ambiguous")
      toast.error(wordRule(dictionary, ruled("noteAmbiguous", target)), { id: "link" });
    else if (note) await follow(note.id);
    else newNote({ title: target });
  } catch (e) {
    if (wanted()) handle(e);
  } finally {
    if (following.get() === asked) following.set(null);
  }
}

export const followLink = (target: string, link: string) => void openLink(target, link);

/**
 * A note's links as the server resolves them: which name no note yet, and following one to the
 * note the server named, the same one its look promised. A link the server hasn't answered for (written since, or offline) is found as openLink
 * finds it.
 */
const readLinks = (links: ResolvedLink[]) => {
  const named = new Map(links.map((l) => [l.target, l.note]));
  return {
    isMissing: (target: string) => named.get(target) === null,
    follow: (target: string, link: string) => {
      const note = named.get(target);
      if (note) void follow(note.id);
      else followLink(target, link);
    },
  };
};

/**
 * The links in note `id` (`GET …/links`). Undefined until the server answers, and for a note it
 * hasn't seen: a link is drawn missing only when the server says so, never because it couldn't
 * be asked.
 */
export function useNoteLinks(id: string | undefined) {
  const asked = useOnServer(id);
  const { data } = useQuery({
    queryKey: keys.links(asked ?? null),
    queryFn: asked ? () => unlessGone(api.links(asked), EMPTY) : skipToken,
    refetchInterval: POLL_MS,
    select: readLinks,
  });
  return data;
}
