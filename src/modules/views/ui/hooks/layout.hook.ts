import type { NewView, View } from "@/app/ui/helpers/api";
import type { Route } from "@/app/ui/helpers/routes";
import { currentRoute } from "@/app/ui/hooks/route.hook";
import { currentSearch, useSearchValue } from "@/modules/search/ui/hooks/search.hook";
import { isLayout, type Layout, shownLayout } from "@/modules/views/domain/layouts";
import {
  chosenLayout,
  keepViewLayout,
  preferredLayout,
  viewLayouts,
} from "@/modules/views/ui/helpers/layout-prefs";
import { usePickedOptions } from "@/modules/views/ui/hooks/view-option.hook";
import {
  isNamed,
  sameQuery,
  useActiveView,
  useShownView,
  useViewMutations,
  viewOf,
} from "@/modules/views/ui/hooks/views.hook";
import { Store } from "@/shared/ui/helpers/store";
import { useStore } from "@/shared/ui/hooks/store.hook";

type Picked = Pick<Route, "q" | "view"> & { layout: string };

/**
 * A layout named by the address the page was opened at or gone back to, for the view or search it
 * names, or picked here for a search no view keeps. It wins while that search is in force, so a
 * shared link shows what its sender saw, and a pick shows at once even offline.
 */
const picked = new Store<Picked | null>(null);

/** Shows a route's search, or the view it names, in the layout it names, if it names one. */
export const pickLayout = ({ q, view, layout }: Pick<Route, "q" | "view" | "layout">) =>
  picked.set(layout ? { q, view, layout } : null);

pickLayout(currentRoute());

/** Whether `pick` was for the search in force: its view by name or id, or else its words. */
const isFor = (pick: Picked, q: string, view: View | undefined) =>
  pick.view ? view !== undefined && isNamed(view, pick.view) : sameQuery(pick.q, q);

/** How `q`, saved as `view` if it is, is shown: here, so the list and its address agree. */
const shownFor = (
  q: string,
  view: View | undefined,
  pick: Picked | null,
  mine: Record<string, Layout>,
  preference: Layout,
) =>
  shownLayout(
    chosenLayout({
      picked: pick && isFor(pick, q, view) ? pick.layout : null,
      view,
      mine: view && mine[view.id],
    }),
    preference,
  );

/** Computes the address layout for `q` up front so pushing it needs no follow-up `replaceState`. */
export function layoutFor(q: string, views: readonly View[]): string {
  const { layout, unknown } = shownFor(
    q,
    viewOf(views, q),
    picked.get(),
    viewLayouts.get(),
    preferredLayout.get(),
  );
  return unknown ?? layout;
}

/**
 * How the search in force is shown (layout-prefs.ts chosenLayout), and `own`, its view's own
 * layout when it has one this app knows, for the picker to mark and offer to go back to.
 * `unknown` is a layout from a newer app, shown as the list.
 */
export function useLayout() {
  const asked = useSearchValue((s) => s.asked);
  const view = useShownView();
  const preference = useStore(preferredLayout);
  const mine = useStore(viewLayouts);
  const pick = useStore(picked);
  const own = isLayout(view?.layout) ? view.layout : null;
  return { ...shownFor(asked, view, pick, mine, preference), own };
}

/**
 * The layout picker's choice: this device's own, never the view's. For a view it is kept per
 * view (the view's own layout goes back to it); otherwise it is this device's preference.
 */
export function useChooseLayout() {
  const view = useActiveView();
  return (layout: Layout) => {
    if (view) {
      picked.set(null);
      keepViewLayout(view.id, layout === view.layout ? null : layout);
    } else {
      picked.set({ q: currentSearch().q, view: null, layout });
      preferredLayout.set(layout);
    }
  };
}

/**
 * A view's own layout, for every device (its menu's Layout): null leaves it to each. This
 * device shows it at once, letting go of its own choice for the view.
 */
export function useSetViewLayout() {
  const { update } = useViewMutations();
  return (view: View, layout: Layout | null) => {
    const pick = picked.get();
    if (pick?.view && isNamed(view, pick.view)) picked.set(null);
    keepViewLayout(view.id, null);
    if (view.layout !== layout) update(view, { layout });
  };
}

/**
 * What a view saved now keeps of how it is shown: a layout picked for this search, and the
 * options set for it. What nobody chose is left out, to stay each device's own.
 */
export function usePickedFor(): Pick<NewView, "layout" | "options"> {
  const q = useSearchValue((s) => s.q);
  const pick = useStore(picked);
  const layout = useLayout().layout;
  const options = usePickedOptions();
  return { ...(pick && !pick.view && sameQuery(pick.q, q) && { layout }), ...options };
}
