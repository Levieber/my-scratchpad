import { useSyncExternalStore } from "react";

import { type HistoryPort, Router, type RouterState } from "@/app/ui/helpers/router";
import { none, type Route } from "@/app/ui/helpers/routes";
import { session } from "@/modules/editor/ui/helpers/session";
import { shownLayout } from "@/modules/views/domain/layouts";
import { preferredLayout } from "@/modules/views/ui/helpers/layout-prefs";
import type { Page } from "@/shared/domain/pages";

const browserHistory: HistoryPort = {
  href: () => `${location.pathname}${location.search}`,
  push: (href) => history.pushState(null, "", href),
  replace: (href) => history.replaceState(history.state, "", href),
};

const router = new Router(browserHistory);

const fallbackLayout = () => shownLayout(null, preferredLayout.get()).layout;

/** The address as the app was opened at, or is now. */
export const currentRoute = router.currentRoute;

/** The full router snapshot (route, pending opening note, pop counter). */
export const currentRouterState = router.get;

/** One value from the router state, so in-place address updates don't re-render unrelated trees. */
export const useRouterValue = <T>(select: (state: RouterState) => T): T =>
  useSyncExternalStore(router.subscribe, () => select(router.get()));

export const usePage = () => useRouterValue((s) => s.route.page);

/** Leaving the notes never waits for the network, as with leaving a note. */
export function go(next: Page) {
  session.flush();
  const to = router.go(next, fallbackLayout());
  if (to.page === "notes") {
    const snap = session.getSnapshot();
    if (!to.note && snap.open) session.close();
    else if (to.note && snap.open && snap.current?.id === to.note) router.setOpening(null);
  }
  return to;
}

/**
 * Asked before a wait, says after it whether the person is still where they were: an answer that
 * comes once they opened something else must not take them from it.
 */
export function stillHere(): () => boolean {
  const moves = router.moves();
  const opened = session.openSeq;
  return () => router.moves() === moves && session.openSeq === opened;
}

/** Navigates to the notes list for All notes or a saved view, pushing one history entry. */
export const navigateNotes = router.showNotes;

/** Opens a documentation page, or their index for null; an open note is saved first. */
export function openDoc(name: string | null) {
  session.flush();
  router.openDoc(name);
}

/** Navigates to a note on `/notes` (keeping what the list shows), pushing one history entry. */
export function navigateToNote(id: string) {
  return router.openNote(id, fallbackLayout());
}

/** Navigates from an open note or another page to the notes list, pushing one history entry. */
export function navigateCloseNote() {
  return router.closeNote(fallbackLayout());
}

/** Replaces the current entry with `/notes` (used for PWA share-target URL cleanup). */
export function replaceToNotes() {
  router.replaceRoute({ page: "notes", ...none, layout: fallbackLayout() });
}

/** Says in the address what the notes show now, in place. Nothing changes while another page is open. */
export function showInAddress(patch: Partial<Omit<Route, "page">>) {
  router.replaceNotes(patch);
}

export const popRoute = router.pop;
export const settleView = router.settleView;
export const setOpeningNote = router.setOpening;
export const finishOpeningNote = router.finishOpening;
