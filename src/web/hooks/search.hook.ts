import { useSyncExternalStore } from "react";

import { currentRoute } from "@/web/hooks/route.hook";
import { SearchStore } from "@/web/lib/search-store";

// The address the app opened at may name a search (lib/routes.ts); hooks/address.hook.ts
// keeps the address following it and syncs both `q` and `asked` synchronously on `popstate`.
const store = new SearchStore(currentRoute().q);

/** Navigation to a view, All notes, or `popstate`: updates `q` and `asked` immediately. */
export const applySearch = store.apply;

/**
 * The search in force. Everything that narrows the list (kind, author, tags, words) is one query
 * string, so a view is just that string saved under a name, and every control edits that string.
 */
export function useSearch() {
  const { q, asked, limit } = useSyncExternalStore(store.subscribe, store.get);
  return {
    q,
    asked,
    limit,
    filter: store.filter,
    loadMore: store.loadMore,
  };
}
