import { operatorValue } from "@/shared/query";
import { useEditor } from "@/web/hooks/editor.hook";
import { useNotes, usePins } from "@/web/hooks/notes.hook";
import { useSearch } from "@/web/hooks/search.hook";
import type { Note } from "@/web/lib/api";

/**
 * What a layout shows. Unless searching, the pinned notes come first (`top`) and aren't in `rest`
 * again.
 */
export type Listed = {
  top: Note[];
  rest: Note[];
  searching: boolean;
  canLoadMore: boolean;
  loadMore: () => void;
  /** A new search, or the next page of this one, is on its way. */
  loading: boolean;
  currentId: string | undefined;
  /** The kind filter in force, so it isn't repeated on every note. */
  kind: string;
};

/** What the main list shows: the search in force, page by page. */
export function useListed(): Listed {
  const { q, asked, limit, loadMore } = useSearch();
  const { notes, canLoadMore, loading } = useNotes(asked, limit);
  const pinned = usePins();
  const currentId = useEditor().current?.id;
  const searching = q !== "";
  const top = searching ? [] : pinned;
  const isTop = new Set(top.map((n) => n.id));
  return {
    top,
    rest: notes.filter((n) => !isTop.has(n.id)),
    searching,
    canLoadMore,
    loadMore,
    loading,
    currentId,
    kind: operatorValue(q, "kind"),
  };
}

const nothing = () => {};

/**
 * What an embedded view shows: the first `limit` notes of its search, nothing pinned first, and
 * not the note it is in (the one open), as a shared note's page leaves it out too (server/shares.ts).
 */
export function useEmbedListed(query: string, limit: number): Listed {
  const { notes, loading } = useNotes(query, limit);
  const currentId = useEditor().current?.id;
  return {
    top: [],
    rest: notes.filter((n) => n.id !== currentId),
    searching: true,
    canLoadMore: false,
    loadMore: nothing,
    loading,
    currentId,
    kind: operatorValue(query, "kind"),
  };
}
