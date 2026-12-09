import { useStore } from "@/web/hooks/store.hook";
import { Store } from "@/web/lib/store";

// Which pages are open, kept while the app is: switching layout or opening a note keeps them, and
// a page opened in one tree (the rail, the main list, an embed) is open in the others too.
const expanded = new Store<ReadonlySet<string>>(new Set());

export const togglePage = (id: string) => {
  const next = new Set(expanded.get());
  if (!next.delete(id)) next.add(id);
  expanded.set(next);
};

/** Whether the pages under `id` are shown, in every tree. */
export const usePageOpen = (id: string) => useStore(expanded).has(id);
