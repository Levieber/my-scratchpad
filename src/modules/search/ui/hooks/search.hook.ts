import { useSyncExternalStore } from "react";

import { currentRoute } from "@/app/ui/hooks/route.hook";
import { reportStep } from "@/modules/docs/ui/helpers/onboarding";
import { type SearchState, SearchStore } from "@/modules/search/ui/helpers/search-store";

// The address the app opened at may name a search (app/ui/helpers/routes.ts); app/ui/hooks/address.hook.ts
// keeps the address following it and syncs both `q` and `asked` synchronously on `popstate`.
const store = new SearchStore(
  currentRoute().q,
  undefined,
  currentRoute().space,
  currentRoute().sort,
);

// A search typed, a tag chosen or a view opened: all change what is asked. The address the app
// opened at asks something too, but nobody searched for it here.
let asked = store.get().asked;
store.subscribe(() => {
  const next = store.get().asked;
  if (next === asked) return;
  asked = next;
  if (next) void reportStep("search");
});

/** What is searched now, for a navigation to write whole into the address. */
export const currentSearch = store.get;

/** Live typing or incremental filter edit: updates `q` at once and `asked` once typing pauses. */
export const filterSearch = store.filter;

/** Navigation to a view, All notes, or `popstate`: updates `q` and `asked` immediately. */
export const applySearch = store.apply;

/** Loads one more page from the current limit. */
export const loadMoreSearch = store.loadMore;

export const setSpace = store.setSpace;

export const setSort = store.setSort;

/**
 * One value from the search in force: everything that narrows the list (author, tags, words) is
 * one query string, with Space apart from it. Reading a single derived value lets a component
 * render again only when that value changes (`Object.is`), never on every keystroke in the box.
 */
export function useSearchValue<T>(select: (search: SearchState) => T): T {
  return useSyncExternalStore(store.subscribe, () => select(store.get()));
}
