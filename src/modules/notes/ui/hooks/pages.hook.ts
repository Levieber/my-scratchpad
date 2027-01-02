import { keepPreviousData, skipToken, useQueries, useQuery } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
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
import { listPath } from "@/app/ui/helpers/api-query";
import { handle } from "@/app/ui/helpers/failures";
import { keys, POLL_MS, queryClient } from "@/app/ui/helpers/queries";
import { newNote } from "@/app/ui/hooks/focus";
import { reportStep } from "@/modules/docs/ui/helpers/onboarding";
import {
  LINK_CHOICE_LIMIT,
  LINK_FETCH_LIMIT,
  rankLinkChoices,
} from "@/modules/editor/ui/helpers/link-picker";
import { openNote } from "@/modules/editor/ui/hooks/editor.hook";
import { noteLinked, sameTitle } from "@/modules/notes/domain/links";
import { listedNote } from "@/modules/notes/ui/hooks/notes.hook";
import { pendingUnder } from "@/modules/offline/ui/helpers/pending";
import { useCached } from "@/modules/offline/ui/hooks/cached.hook";
import { online } from "@/modules/offline/ui/hooks/online.hook";
import { useOnServer, usePending } from "@/modules/offline/ui/hooks/pending.hook";
import type { PropertySort } from "@/modules/properties/domain/properties";
import { orderNotes, readNoteSort, sortText } from "@/modules/views/domain/sorting";
import type { LinkedNote } from "@/shared/domain/domain";
import { NOTE_ID } from "@/shared/domain/ids";
import { ruled } from "@/shared/domain/rules";
import { wordRule } from "@/shared/i18n";
import { dictionary, locale, t } from "@/shared/ui/helpers/lang";

const EMPTY: never[] = [];
const TITLES = new Intl.Collator(locale, { sensitivity: "base", numeric: true });

// A page holds few notes; more than this and a page has become a list, which a search serves.
export const MOST = 200;

const byTitle = (notes: Note[]) => notes.toSorted((a, b) => TITLES.compare(a.title, b.title));

/**
 * The notes under `parent` (`none`: at the top), by title, including those not synced yet. With
 * `pages`, only those that are pages, asked of the server as pages so plain notes never crowd them
 * out (the rail's tree); a note that just became a page shows once its new subpage is sent.
 * Until the server answers (`answered`), an empty list says nothing of what is there.
 */
export function useSubpages(
  parent: string | null,
  {
    enabled = true,
    pages = false,
    sort,
  }: { enabled?: boolean; pages?: boolean; sort?: PropertySort | null } = {},
) {
  const under = parent ?? "none";
  const pending = usePending();
  const text = sort ? sortText(sort) : undefined;
  const select = useCallback(
    (list: Note[]) => {
      const notes = pendingUnder(list, pending, under);
      const shown = pages ? notes.filter((n) => n.subpages > 0) : notes;
      // From its text, which is what stays the same between renders.
      const by = text ? readNoteSort(text) : null;
      return by ? orderNotes(shown, by) : byTitle(shown);
    },
    [pending, under, pages, text],
  );
  const args = { parent: under, pages, limit: MOST, ...(text && { sort: text }) };
  const { data } = useQuery({
    queryKey: keys.children(under, pages, text),
    queryFn: () => api.list(args),
    enabled,
    refetchInterval: POLL_MS,
    select,
  });
  const cachedList = useCached<Note[]>(
    enabled && data === undefined ? listPath(args) : null,
    EMPTY,
  );
  const cached = useMemo(
    () => (cachedList.length > 0 ? select(cachedList) : undefined),
    [cachedList, select],
  );
  return { notes: data ?? cached ?? EMPTY, answered: data !== undefined || cached !== undefined };
}

/** Whether a page's list stopped at `MOST`: the server sends the latest, the rest unsaid. */
export const cutShort = (notes: readonly Note[]) => notes.length >= MOST;

export const CUT_SHORT = t.notes.cutShort(MOST);

/**
 * The pages (notes with notes under them) a search for `text` finds, most recently updated
 * first, for `in:` in the search box; none asked for while `text` is null.
 */
export function usePageChoices(text: string | null) {
  const { data } = useQuery({
    queryKey: keys.pageChoices(text),
    queryFn: text === null ? skipToken : () => api.list({ q: text, pages: true, limit: 100 }),
    placeholderData: keepPreviousData,
  });
  return data ?? EMPTY;
}

/**
 * The notes a `[[` can link to, for what is typed after it; none asked for while `text` is null.
 * Title matches rank first (exact, prefix, substring), then body/other matches, excluding `self`.
 */
export function useLinkChoices(text: string | null, self: string | undefined) {
  const { data, isPending } = useQuery({
    queryKey: keys.linkChoices(text),
    queryFn: text === null ? skipToken : () => api.list({ q: text, limit: LINK_FETCH_LIMIT }),
    placeholderData: keepPreviousData,
  });
  const choices = useMemo(
    () => (text === null || !data ? EMPTY : rankLinkChoices(data, text, self, LINK_CHOICE_LIMIT)),
    [text, data, self],
  );
  return { choices, loading: text !== null && isPending };
}

// A title can look like an id (`in:renovation`): no note with it is an answer, not an error.
const titleOf = (id: string) =>
  api.get(id).then(
    (note) => note.title,
    (e: unknown) => {
      if (isRefusal(e) && e.status === 404) return null;
      throw e;
    },
  );

/** The title of the page `in:` names: by id, once read; a title is its own. */
export function usePageTitle(page: string) {
  const id = NOTE_ID.test(page) ? page : null;
  const { data } = useQuery({
    queryKey: keys.title(id),
    queryFn: id ? () => titleOf(id) : skipToken,
    staleTime: POLL_MS,
  });
  return data ?? page;
}

/** A note as this device read it already: open, or in a list. */
export const cachedNote = (id: string) =>
  queryClient.getQueryData<Note>(keys.note(id)) ?? listedNote(id);

/**
 * The titles of the pages listed notes are under (`ids`), by id: what this device read of each
 * already, else asked for. One query a page however many rows name it, polled with the lists, so
 * a rename (here, by an agent, on another device) reaches the rows; a page not known yet, or gone,
 * is missing.
 */
export function useParentTitles(ids: readonly string[]): ReadonlyMap<string, string> {
  return useQueries({
    queries: ids.map((id) => ({
      queryKey: keys.title(id),
      queryFn: (): string | Promise<string | null> => cachedNote(id)?.title ?? titleOf(id),
      initialData: () => cachedNote(id)?.title,
      staleTime: POLL_MS,
      refetchInterval: POLL_MS,
    })),
    combine: (results) =>
      new Map(
        ids.flatMap((id, i) => {
          const title = results[i]?.data;
          return typeof title === "string" ? [[id, title] as const] : [];
        }),
      ),
  });
}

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

/** Follows a link to a note; one to a title nobody has yet starts that note. */
export async function openLink(target: string) {
  try {
    const note = await resolveLink(target);
    if (note === "ambiguous")
      toast.error(wordRule(dictionary, ruled("noteAmbiguous", target)), { id: "link" });
    else if (note) await follow(note.id);
    else newNote({ title: target });
  } catch (e) {
    handle(e);
  }
}

/** The notes linking to `note` (`[[its title]]`, `[[its id]]`), latest first. */
export function useBacklinks(note: Note) {
  const asked = useOnServer(note.id);
  const { data } = useQuery({
    queryKey: keys.backlinks(asked ?? null),
    queryFn: asked ? () => unlessGone(api.backlinks(asked), EMPTY) : skipToken,
    refetchInterval: POLL_MS,
  });
  return data ?? EMPTY;
}

/**
 * A note's links as the server resolves them: which name no note yet, and following one to the
 * note the server named, the same one its look promised. A link the server hasn't answered for (written since, or offline) is found as openLink
 * finds it.
 */
const readLinks = (links: ResolvedLink[]) => {
  const named = new Map(links.map((l) => [l.target, l.note]));
  return {
    isMissing: (target: string) => named.get(target) === null,
    follow: (target: string) => {
      const note = named.get(target);
      void (note ? follow(note.id) : openLink(target));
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
