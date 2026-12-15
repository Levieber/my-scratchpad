import { useSyncExternalStore } from "react";

import { currentRoute } from "@/web/hooks/route.hook";
import { SearchStore } from "@/web/lib/search-store";

// The address the app opened at may name a search (lib/routes.ts); hooks/address.hook.ts
// keeps the address following it and syncs both `q` and `asked` synchronously on `popstate`.
const store = new SearchStore(
  currentRoute().q,
  undefined,
  currentRoute().space,
  currentRoute().sort,
);

/** What is searched now, for a navigation to write whole into the address. */
export const currentSearch = store.get;

/** Navigation to a view, All notes, or `popstate`: updates `q` and `asked` immediately. */
export const applySearch = store.apply;

export const setSpace = store.setSpace;

export const setSort = store.setSort;

/**
 * The search in force. Everything that narrows the list (author, tags, words) is one query
 * string, so a view is just that string saved under a name, and every control edits that string.
 * The Space is apart from it: it narrows whichever search or view is in force, as one more click.
 */
export function useSearch() {
  const search = useSyncExternalStore(store.subscribe, store.get);
  return { ...search, filter: store.filter, loadMore: store.loadMore, setSpace, setSort };
}
