import { useState } from "react";

import { replacing } from "@/shared/layouts";
import type { LayoutOptions } from "@/web/components/notes/layout-settings";
import { useSearch } from "@/web/hooks/search.hook";
import { useStore } from "@/web/hooks/store.hook";
import { useViewMutations } from "@/web/hooks/views.hook";
import type { NewView, View } from "@/web/lib/api";
import { Store } from "@/web/lib/store";

// Options set on this page for a search (the main list's, an embed's), by the search as views
// compare them: they show at once, even offline, over the view's.
const picked = new Store<Readonly<Record<string, Record<string, unknown>>>>({});

const searchKey = (q: string) => q.trim().toLowerCase();

/**
 * The options set for the search in force while it has no view, for a view saved now to keep:
 * otherwise saving it would forget the board's columns or the table's order just chosen.
 */
export function usePickedOptions(): Pick<NewView, "options"> {
  const { q } = useSearch();
  const set = Object.entries(useStore(picked)[searchKey(q)] ?? {}).filter(
    ([, value]) => value !== null,
  );
  return set.length ? { options: Object.fromEntries(set) } : {};
}

/**
 * The layout options of the search `q`, and setting them: kept by `view`, the view showing it, if
 * there is one (the search in force's, or the one an embed names). Only the option set is sent,
 * so the view's others, known here or not, stay as they are.
 */
export function useViewOptions(q: string, view: View | undefined): LayoutOptions {
  const { update } = useViewMutations();
  const mine = useStore(picked)[searchKey(q)] ?? {};
  return {
    get: (name) => (name in mine ? mine[name] : view?.options[name]),
    set: (name, next, whole) => {
      picked.set({ ...picked.get(), [searchKey(q)]: { ...mine, [name]: next } });
      if (view)
        update(view, { options: { [name]: whole ? replacing(view.options[name], next) : next } });
    },
  };
}

/** Options from `initial`, changed on this page only and never sent: a shared note's views. */
export function useLocalOptions(initial: Record<string, unknown>): LayoutOptions {
  const [values, setValues] = useState(initial);
  return {
    get: (name) => values[name],
    set: (name, next) => setValues((v) => ({ ...v, [name]: next })),
  };
}
