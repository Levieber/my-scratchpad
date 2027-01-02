import { useState } from "react";

import type { Note } from "@/app/ui/helpers/api";
import { type Computing, computingOf, NO_COMPUTING } from "@/modules/blocks/ui/helpers/computing";
import { useEditor } from "@/modules/editor/ui/hooks/editor.hook";
import { includeRecords } from "@/modules/notes/ui/helpers/records";
import { useNotes, usePins } from "@/modules/notes/ui/hooks/notes.hook";
import type { PropertySort } from "@/modules/properties/domain/properties";
import { loadMoreSearch, useSearchValue } from "@/modules/search/ui/hooks/search.hook";
import { sortOfOption, sortText } from "@/modules/views/domain/sorting";
import { useListOptions } from "@/modules/views/ui/hooks/view-option.hook";
import { useStore } from "@/shared/ui/hooks/store.hook";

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
  /** The server has answered: an empty list means there are none, and counts may be given. */
  answered: boolean;
  /** The first answer, a new search or the next page of this one is on its way. */
  loading: boolean;
  /** The notes shown answer an earlier search, sort or Space: this one's are on their way. */
  stale: boolean;
  currentId: string | undefined;
};

/** What the main list shows: the search in force, page by page. */
export function useListed(): Listed {
  const asked = useSearchValue((s) => s.asked);
  const limit = useSearchValue((s) => s.limit);
  const space = useSearchValue((s) => s.space);
  // A sort puts every note in its place, the pinned ones too: they are no longer first.
  const options = useListOptions();
  const sort = sortOfOption(options.get("sort"));
  const records = useStore(includeRecords);
  const computing = computingOf(options);
  const { notes, canLoadMore, answered, loading, stale } = useNotes(
    asked,
    limit,
    space,
    undefined,
    sort ? sortText(sort) : undefined,
    records,
    computing,
  );
  const pinned = usePins();
  const currentId = useEditor().current?.id;
  // A Space narrows as a search does: what is pinned, and the whole tree, are in every Space.
  // While the previous list stays on screen dimmed (`stale`), its pinned section stays with it
  // instead of unmounting and remounting rows before the new results arrive.
  const nextSearching = asked !== "" || space !== null;
  const [searching, setSearching] = useState(nextSearching);
  if (!stale && searching !== nextSearching) setSearching(nextSearching);
  const top = searching || sort ? [] : pinned;
  const isTop = new Set(top.map((n) => n.id));
  return {
    top,
    rest: notes.filter((n) => !isTop.has(n.id)),
    searching,
    canLoadMore,
    loadMore: loadMoreSearch,
    answered,
    loading,
    stale,
    currentId,
  };
}

const nothing = () => {};

/**
 * What an embedded view shows: the first `limit` notes of its search, nothing pinned first, and
 * not the note it is in (the one open), as a shared note's page leaves it out too (sharing/server/shares.ts).
 */
export function useEmbedListed(
  query: string,
  limit: number,
  zone?: string,
  sort?: PropertySort | null,
  computing: Computing = NO_COMPUTING,
): Listed {
  const { notes, answered, loading, stale } = useNotes(
    query,
    limit,
    null,
    zone,
    sort ? sortText(sort) : undefined,
    false,
    computing,
  );
  const currentId = useEditor().current?.id;
  return {
    top: [],
    // A note waiting here may come on top of a whole page.
    rest: notes.slice(0, limit).filter((n) => n.id !== currentId),
    searching: true,
    canLoadMore: false,
    loadMore: nothing,
    answered,
    loading,
    stale,
    currentId,
  };
}
