import { keepPreviousData, skipToken, useQueries, useQuery } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";

import { api, isRefusal, type Note, unlessGone } from "@/app/ui/helpers/api";
import { listPath } from "@/app/ui/helpers/api-query";
import { cachedNote, keys, POLL_MS, searchHere } from "@/app/ui/helpers/queries";
import {
  LINK_CHOICE_LIMIT,
  LINK_FETCH_LIMIT,
  rankLinkChoices,
} from "@/modules/editor/ui/helpers/link-picker";
import { noteLinks, sameTitle } from "@/modules/notes/domain/links";
import { notesNamed } from "@/modules/notes/ui/hooks/named.hook";
import { useReadHere } from "@/modules/notes/ui/hooks/path.hook";
import { withFound, withPagesMade } from "@/modules/offline/ui/helpers/found";
import { localNote, pendingUnder } from "@/modules/offline/ui/helpers/pending";
import { useCached } from "@/modules/offline/ui/hooks/cached.hook";
import { useOnServer, usePending } from "@/modules/offline/ui/hooks/pending.hook";
import type { PropertySort } from "@/modules/properties/domain/properties";
import { orderNotes, readNoteSort, sortText } from "@/modules/views/domain/sorting";
import { NOTE_ID } from "@/shared/domain/ids";
import { locale, t } from "@/shared/ui/helpers/lang";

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
  const pending = usePending();
  const read = useReadHere();
  return useMemo(
    () =>
      text === null
        ? EMPTY
        : withPagesMade(data ?? EMPTY, pending, searchHere(text, null, { read })),
    [text, data, pending, read],
  );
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
  const pending = usePending();
  const read = useReadHere();
  const choices = useMemo(
    () =>
      text === null
        ? EMPTY
        : rankLinkChoices(
            withFound(data ?? EMPTY, pending, searchHere(text, null, { read })),
            text,
            self,
            LINK_CHOICE_LIMIT,
          ),
    [text, data, pending, read, self],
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

/** How the body of an edit links to `note`: by its id, by its title, or not at all. */
function linksTo(note: Note, body: string) {
  const targets = noteLinks(body).map((l) => l.target);
  if (targets.includes(note.id)) return "id";
  return targets.some((target) => sameTitle(target, note.title)) ? "title" : null;
}

/**
 * The notes linking to `note` (`[[its title]]`, `[[its id]]`), latest first, as they will be once
 * the outbox is sent.
 */
export function useBacklinks(note: Note) {
  const asked = useOnServer(note.id);
  const { data = EMPTY } = useQuery({
    queryKey: keys.backlinks(asked ?? null),
    queryFn: asked ? () => unlessGone(api.backlinks(asked), EMPTY) : skipToken,
    refetchInterval: POLL_MS,
  });
  const pending = usePending();
  const edits = useMemo(
    () =>
      pending.flatMap((p) =>
        p.op === "save" && p.id !== note.id ? [{ p, by: linksTo(note, p.fields.body) }] : [],
      ),
    [pending, note],
  );
  // Another note may have the title too: whether it names this one is asked as a link asks it.
  const title = edits.some(({ by }) => by === "title") ? note.title : null;
  const { data: named } = useQuery({
    queryKey: keys.named(title),
    queryFn: title
      ? () =>
          notesNamed(title).then(({ link, doubt }) => ({
            id: link?.id ?? null,
            settled: link !== undefined && !doubt,
          }))
      : skipToken,
    refetchInterval: POLL_MS,
  });
  return useMemo(() => {
    const gone = new Set(pending.flatMap((p) => (p.op === "delete" ? [p.id] : [])));
    const linking = new Set<string>();
    for (const { p, by } of edits) {
      if (by === "id" || (by === "title" && named?.id === note.id)) linking.add(p.id);
      // In doubt, what the server said of it stays.
      else if (by === null || named?.settled) gone.add(p.id);
    }
    const listed = new Set(data.map((n) => n.id));
    const fresh = edits.flatMap(({ p }) =>
      linking.has(p.id) && !listed.has(p.id) ? [localNote(p.id, p.fields)] : [],
    );
    return [...fresh.toReversed(), ...data.filter((n) => !gone.has(n.id))];
  }, [data, pending, edits, named, note.id]);
}
