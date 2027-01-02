import { hrefOf, none, type Route, routeOf } from "@/app/ui/helpers/routes";
// Browser history state machine for the PWA's addresses (app/ui/helpers/routes.ts). Plain TypeScript with an
// injectable history port so unit tests and property laws exercise every push, replace and popstate
// sequence without a browser.
import { type Page, PAGES } from "@/shared/domain/pages";

export type HistoryPort = {
  /** The current `pathname + search`, e.g. `location.pathname + location.search`. */
  href: () => string;
  push: (href: string) => void;
  replace: (href: string) => void;
};

export type RouterState = {
  route: Route;
  /** The note id currently being loaded for `route`, before EditorSession displays it. */
  opening: string | null;
  /**
   * The saved view an address was opened or gone back to by, until its search is in force. A route
   * keeps naming its view after that, so `route.view` alone can't say one is still to be applied.
   */
  pendingView: string | null;
  /** Incremented on every `pop()`, so `useAddress` never clobbers a popped history entry. */
  popSeq: number;
};

const urlParts = (href: string) => {
  const i = href.indexOf("?");
  return i < 0
    ? { pathname: href, search: "" }
    : { pathname: href.slice(0, i), search: href.slice(i) };
};

const sameRoute = (a: Route, b: Route) =>
  a.page === b.page &&
  a.q === b.q &&
  a.layout === b.layout &&
  a.note === b.note &&
  a.view === b.view &&
  a.space === b.space &&
  a.sort === b.sort &&
  a.doc === b.doc;

/**
 * Coordinates meaningful navigations (`push`) and incremental address updates (`replace`) against
 * browser history, deduplicating consecutive identical URLs and syncing state on `pop()`.
 */
export class Router {
  private port: HistoryPort;
  private href: string;
  private notes: Route;
  private state: RouterState;
  private listeners = new Set<() => void>();
  private moved = 0;

  constructor(port: HistoryPort) {
    this.port = port;
    this.href = port.href();
    const initial = routeOf(urlParts(this.href));
    // The note an older link named in the query (`/?note=…`, `/notes?note=…`) is at its own
    // address now: the entry is replaced, so Back doesn't return to the old form.
    if (initial.page === "notes" && initial.note && hrefOf(initial) !== this.href) {
      this.href = hrefOf(initial);
      port.replace(this.href);
    }
    this.notes =
      initial.page === "notes" ? initial : routeOf({ pathname: PAGES.notes, search: "" });
    this.state = {
      route: initial,
      opening: initial.note,
      pendingView: initial.view,
      popSeq: 0,
    };
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  };

  get = () => this.state;

  currentRoute = () => this.state.route;

  /**
   * How many times the person went somewhere. An address that only follows what is on the screen (a
   * search being typed, a note getting its id at its first save) is the same place.
   */
  moves = () => this.moved;

  notesRoute = () => this.notes;

  /** Navigates to a top-level page, returning to the remembered notes route for `"notes"`. */
  go = (page: Page, fallbackLayout: string | null = null) => {
    if (page === "notes") {
      const to =
        this.notes.layout || !fallbackLayout
          ? this.notes
          : { ...this.notes, layout: fallbackLayout };
      this.pushRoute(to, to.note);
      return to;
    }
    const to: Route = { page, ...none };
    this.pushRoute(to, null);
    return to;
  };

  /** Opens a documentation page, or their index for null, pushing one entry. */
  openDoc = (doc: string | null) => this.pushRoute({ page: "docs", ...none, doc }, null);

  /** Opens the notes list for a search or a saved view, pushing one history entry. */
  showNotes = (shown: Pick<Route, "q" | "view" | "layout" | "space" | "sort">) => {
    const to: Route = { ...none, ...shown, page: "notes", note: null };
    this.settleView();
    this.pushRoute(to, null);
    return to;
  };

  /** Opens a note on `/notes` (keeping what the list shows), pushing one entry. */
  openNote = (id: string, fallbackLayout: string | null = null) => {
    const layout = this.notes.layout ?? fallbackLayout;
    const to: Route = { ...this.notes, layout, note: id };
    this.pushRoute(to, id);
    return to;
  };

  /** Closes the open note back to the notes list, pushing one history entry. */
  closeNote = (fallbackLayout: string | null = null) => {
    const layout = this.notes.layout ?? fallbackLayout;
    const to: Route = { ...this.notes, layout, note: null };
    this.pushRoute(to, null);
    return to;
  };

  /**
   * Replaces the current history entry with a full route (e.g. PWA share-target cleanup),
   * without pushing a new entry.
   */
  replaceRoute = (to: Route) => {
    const nextHref = hrefOf(to);
    if (to.page === "notes") this.notes = to;
    if (nextHref !== this.href) {
      this.port.replace(nextHref);
      this.href = nextHref;
    }
    this.update({ route: to, opening: to.note });
  };

  /**
   * Updates the notes address in place (`replaceState`), e.g. debounced search typing, layout
   * tweaks, initial view resolution, or newly-saved note ids. Never pushes; no-ops off `/notes`.
   */
  replaceNotes = (patch: Partial<Omit<Route, "page">>) => {
    const next: Route = { ...this.notes, ...patch, page: "notes" };
    const nextHref = hrefOf(next);
    this.notes = next;
    if (this.state.route.page !== "notes") return;
    if (nextHref !== this.href) {
      this.port.replace(nextHref);
      this.href = nextHref;
    }
    this.update({ route: next });
  };

  /** Reads the new browser location after `popstate` and notifies subscribers synchronously. */
  pop = (): Route => {
    this.moved++;
    const href = this.port.href();
    const next = routeOf(urlParts(href));
    this.href = href;
    if (next.page === "notes") this.notes = next;
    this.state = {
      route: next,
      opening: next.note,
      pendingView: next.view,
      popSeq: this.state.popSeq + 1,
    };
    this.emit();
    return next;
  };

  /** The view the address named is in force, or there is none by that name. */
  settleView = () => {
    if (this.state.pendingView === null) return;
    this.state = { ...this.state, pendingView: null };
    this.emit();
  };

  setOpening = (id: string | null) => {
    if (this.state.opening === id) return;
    this.state = { ...this.state, opening: id };
    this.emit();
  };

  finishOpening = (id: string) => {
    if (this.state.opening !== id) return;
    this.state = { ...this.state, opening: null };
    this.emit();
  };

  private pushRoute(to: Route, opening: string | null) {
    this.moved++;
    const nextHref = hrefOf(to);
    if (to.page === "notes") this.notes = to;
    if (nextHref !== this.href) {
      this.port.push(nextHref);
      this.href = nextHref;
    }
    this.update({ route: to, opening });
  }

  private update(patch: Partial<Pick<RouterState, "route" | "opening">>) {
    const route = patch.route ?? this.state.route;
    const opening = patch.opening !== undefined ? patch.opening : this.state.opening;
    if (sameRoute(route, this.state.route) && opening === this.state.opening) return;
    this.state = { ...this.state, route, opening };
    this.emit();
  }

  private emit() {
    this.listeners.forEach((fn) => fn());
  }
}
