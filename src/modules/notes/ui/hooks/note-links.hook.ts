// The links in a note: which name a note, and opening the one a link names.
import { skipToken, useQuery } from "@tanstack/react-query";
import { useMemo, useSyncExternalStore } from "react";
import { toast } from "sonner";

import { api, Offline, type ResolvedLink, unlessGone } from "@/app/ui/helpers/api";
import { handle } from "@/app/ui/helpers/failures";
import { keys, POLL_MS, queryClient } from "@/app/ui/helpers/queries";
import { newNote } from "@/app/ui/hooks/focus";
import { stillHere } from "@/app/ui/hooks/route.hook";
import { reportStep } from "@/modules/docs/ui/helpers/onboarding";
import { openNote } from "@/modules/editor/ui/hooks/editor.hook";
import { noteLinked } from "@/modules/notes/domain/links";
import { notesNamed, readAlready } from "@/modules/notes/ui/hooks/named.hook";
import { listsRead } from "@/modules/notes/ui/hooks/notes.hook";
import { waitsNamed } from "@/modules/offline/ui/helpers/named";
import type { Pending } from "@/modules/offline/ui/helpers/outbox";
import { outbox } from "@/modules/offline/ui/helpers/storage";
import { useKeptNotes } from "@/modules/offline/ui/hooks/cached.hook";
import { useOnline } from "@/modules/offline/ui/hooks/online.hook";
import { useOnServer, usePending } from "@/modules/offline/ui/hooks/pending.hook";
import { ruled } from "@/shared/domain/rules";
import { wordRule } from "@/shared/i18n";
import { dictionary, t } from "@/shared/ui/helpers/lang";
import { Store } from "@/shared/ui/helpers/store";
import { useStore } from "@/shared/ui/hooks/store.hook";

const EMPTY: never[] = [];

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
 * Follows a link to a note; one to a title nobody has yet starts that note, and only the server can
 * say that nobody has it. An answer that comes after the person went elsewhere, or clicked another
 * link, does nothing.
 */
async function openLink(target: string, link: string) {
  const asked = { link, here: stillHere() };
  const wanted = () => asked.here() && following.get() === asked;
  following.set(asked);
  try {
    const named = await notesNamed(target);
    const note = noteLinked(target, named);
    if (!wanted()) return;
    if (note === "ambiguous")
      toast.error(wordRule(dictionary, ruled("noteAmbiguous", target)), { id: "link" });
    else if (note) await follow(note.id);
    // Until its delete is sent the note is still there, and an id is no title for another.
    else if (outbox.all().some((p) => p.op === "delete" && p.id === target)) await follow(target);
    else if (!named.doubt) newNote({ title: target });
    else if (!(named.doubt instanceof Offline)) handle(named.doubt);
    else toast.warning(t.editor.linkUnknown(target), { id: "link" });
  } catch (e) {
    if (wanted()) handle(e);
  } finally {
    if (following.get() === asked) following.set(null);
  }
}

export const followLink = (target: string, link: string) => void openLink(target, link);

type Known = { reads: number; has: (target: string) => boolean };
let known: Known | undefined;

/** What the lists read here name: another value once one was read again, as it may name more. */
function knownNow(): Known {
  const reads = listsRead();
  if (known?.reads !== reads) known = { reads, has: (target) => readAlready(target) };
  return known;
}

const onRead = (changed: () => void) => queryClient.getQueryCache().subscribe(changed);
const never = () => () => {};

/** `knownNow`, followed while `offline`, when it says which notes are here. */
const useKnown = (offline: boolean) =>
  useSyncExternalStore(offline ? onRead : never, () => (offline ? knownNow() : undefined));

/**
 * A note's links as the server resolves them: which name no note yet, and following one to the
 * note the server named, the same one its look promised. A link the server hasn't answered for
 * (written since, or offline), or that a change waiting here bears on, is found as openLink finds it.
 */
const readLinks = (
  links: ResolvedLink[],
  waiting: readonly Pending[],
  reached: boolean,
  kept: ReadonlySet<string> | undefined,
  here: Known | undefined,
) => {
  const named = new Map(links.map((l) => [l.target, l.note]));
  return {
    /** What to say of a link drawn as missing, or null for one that isn't. */
    missing: (target: string) => {
      const note = named.get(target);
      if (note || waitsNamed(target, waiting)) return null;
      if (reached) return note === null ? t.editor.createLinked : null;
      // Where the server wasn't asked, a link by id may be to a note the service worker kept, once
      // that is known. Where it said that there is none, what was kept is of a note deleted since.
      const unread = note === undefined && (!kept || kept.has(target));
      return unread || here?.has(target) ? null : t.editor.linkNotHere;
    },
    follow: (target: string, link: string) => {
      const note = named.get(target);
      const changes = waitsNamed(target, waiting) || waiting.some((p) => p.id === note?.id);
      if (note && !changes) void follow(note.id);
      else followLink(target, link);
    },
  };
};

/**
 * The links in note `id` (`GET …/links`). Undefined until the server answers, and for a note it
 * hasn't seen: online, a link is drawn missing only when the server says so. Offline there is nobody to
 * ask, so one that this device knows no note for is drawn missing too, without promising to create it.
 */
export function useNoteLinks(id: string | undefined) {
  const asked = useOnServer(id);
  const waiting = usePending();
  const reached = useOnline();
  const kept = useKeptNotes(!reached);
  const here = useKnown(!reached);
  const { data, isFetched } = useQuery({
    queryKey: keys.links(asked ?? null),
    queryFn: asked ? () => unlessGone(api.links(asked), EMPTY) : skipToken,
    refetchInterval: POLL_MS,
  });
  // Offline, the service worker answers what the server said last: until it did, or had nothing to
  // say, nothing is missing. Asking again after that changes no link's look.
  const asking = data === undefined && (reached || (asked !== undefined && !isFetched));
  return useMemo(
    () => (asking ? undefined : readLinks(data ?? [], waiting, reached, kept, here)),
    [asking, data, waiting, reached, kept, here],
  );
}
