import { useState } from "react";

import type { NewView, View } from "@/app/ui/helpers/api";
import { useViews } from "@/modules/notes/ui/hooks/notes.hook";
import { currentSearch, setSort, useSearchValue } from "@/modules/search/ui/hooks/search.hook";
import { mergeViewOptions } from "@/modules/views/domain/layouts";
import { optionOf, readNoteSort, sortOfOption, sortText } from "@/modules/views/domain/sorting";
import type { LayoutOptions } from "@/modules/views/ui/components/layout-settings";
import {
  sameQuery,
  useShownView,
  useViewMutations,
  viewOf,
} from "@/modules/views/ui/hooks/views.hook";
import { Store } from "@/shared/ui/helpers/store";
import { useStore } from "@/shared/ui/hooks/store.hook";

// Options set on this page for the main list's search: they show at once, even offline, over the
// view's.
const picked = new Store<{ q: string; values: Record<string, unknown> } | null>(null);

/**
 * The options set for the search in force while it has no view, for a view saved now to keep:
 * otherwise saving it would forget the board's columns or the table's order just chosen.
 */
export function usePickedOptions(): Pick<NewView, "options"> {
  const q = useSearchValue((s) => s.q);
  const sort = useSearchValue((s) => s.sort);
  const pick = useStore(picked);
  const set = Object.entries({
    ...(pick && sameQuery(pick.q, q) ? pick.values : {}),
    // The search's own order is in the address, not here; a view saved now keeps it.
    ...(sort && { sort: optionOf(readNoteSort(sort)!) }),
  }).filter(([, value]) => value !== null);
  return set.length ? { options: Object.fromEntries(set) } : {};
}

/**
 * The change that sets option `name` to `next`: only that option is sent, and the server merges
 * it (mergeViewOptions: a whole grouping replaces the old one).
 */
const optionPatch = (name: string, next: unknown) => ({ options: { [name]: next } });

/**
 * The main list's layout options, for the search in force: kept by its view, if it has one. Only
 * the option set is sent, so the view's others, known here or not, stay as they are.
 */
export function useListOptions(): LayoutOptions {
  const asked = useSearchValue((s) => s.asked);
  const sort = useSearchValue((s) => s.sort);
  const view = useShownView();
  const { views } = useViews();
  const { update } = useViewMutations();
  const pick = useStore(picked);
  const mine =
    pick && (sameQuery(pick.q, asked) || sameQuery(pick.q, currentSearch().q)) ? pick.values : {};
  // Without a view the order is the search's: kept in the address, so a reload or a link has it.
  const plain = sort ? readNoteSort(sort) : null;
  return {
    get: (name) =>
      name === "sort" && !view
        ? plain && optionOf(plain)
        : name in mine
          ? mine[name]
          : view?.options[name],
    set: (name, next) => {
      // For the search in the box, which may have left the view shown: that one isn't to change.
      const q = currentSearch().q;
      const active = viewOf(views, q);
      if (name === "sort" && !active) {
        const read = sortOfOption(next);
        setSort(read ? sortText(read) : null);
        return;
      }
      // From the store, not this render: one submit sets several options (groupBy, groups, rowsBy).
      const latest = picked.get();
      const values = latest && sameQuery(latest.q, q) ? latest.values : {};
      picked.set({ q, values: { ...values, [name]: next } });
      if (active) update(active, optionPatch(name, next));
    },
  };
}

/**
 * Options from `base`, changed on this page only and never sent: what a shared note's views show,
 * and what an embed shows over its view's. What is set here wins while the page is open; the rest
 * follows `base` as it changes.
 */
export function usePageOptions(base: Record<string, unknown>): LayoutOptions {
  const [mine, setMine] = useState<Record<string, unknown>>({});
  return {
    get: (name) => (name in mine ? mine[name] : base[name]),
    set: (name, next) => setMine((m) => ({ ...m, [name]: next })),
  };
}

/**
 * An embedded view's options: what its block sets (`own`, blocks/domain/embeds.ts embedOptions) over what
 * the view it names keeps. A change is kept by that view, as the main list's view keeps it, unless
 * the block sets that option, which the view couldn't change; a search's own (`query:`) are this
 * page's alone, apart from the main list's.
 */
export function useEmbedOptions(
  view: View | undefined,
  own: Record<string, unknown>,
): LayoutOptions {
  const { update } = useViewMutations();
  const page = usePageOptions(mergeViewOptions(view?.options ?? {}, own));
  return {
    get: page.get,
    set: (name, next) => {
      page.set(name, next);
      if (view && !(name in own)) update(view, optionPatch(name, next));
    },
  };
}
