import { readNoteSort } from "@/modules/views/domain/sorting";
// The PWA's addresses, read and built in one place: the page (shared/domain/pages.ts) and, on the notes,
// what they show: `/notes/<id>?view=…&q=…&layout=…&space=…` (the open note is the path, the list
// it came from a query). A link or a reload reopens the same view from them, shown the same way
// and kept to the same Space.
// Measured against TanStack Router (+28 KB gz, about a fifth of the app): this is all it needed.
import {
  docsNameOf,
  docsPath,
  type Page,
  noteIdOf,
  notePath,
  pageOf,
  PAGES,
} from "@/shared/domain/pages";

export type Route = {
  page: Page;
  /** The search, operators included (search/domain/query.ts). */
  q: string;
  /** As written: possibly a layout from a newer app, which shows as the list. */
  layout: string | null;
  /** The open note's id. */
  note: string | null;
  /** A saved view's name (or id), standing for its search: the view's search while it is in force. */
  view: string | null;
  /** The Space the notes keep to (a Space note's id), or `none` for those in no Space. */
  space: string | null;
  /** How a search with no saved view is ordered (`sort=`, views/domain/sorting.ts), if the address says. */
  sort: string | null;
  /** The documentation page's name, on /docs. */
  doc: string | null;
};

/** What a page with nothing in its address has. */
export const none = {
  q: "",
  layout: null,
  note: null,
  view: null,
  space: null,
  sort: null,
  doc: null,
};

/**
 * What an address says. Notes parameters live on `/notes`, and legacy/direct links on `/`
 * (`/?note=…`, `/?q=…`, `/?view=…`, `/?layout=…`) route to `notes` so bookmarks keep working; so
 * does `?note=…` on `/notes`, the open note's address before it had a path of its own (`/notes/<id>`,
 * which wins where both are written).
 * Other pages ignore query parameters.
 */
export function routeOf({ pathname, search }: { pathname: string; search: string }): Route {
  const page = pageOf(pathname);
  if (page === "docs") return { page, ...none, doc: docsNameOf(pathname) };
  if (page !== "notes" && page !== "home") return { page, ...none };
  const p = new URLSearchParams(search);
  const q = p.get("q") ?? "";
  const layout = p.get("layout") || null;
  const note = noteIdOf(pathname) ?? (p.get("note") || null);
  const view = p.get("view") || null;
  const space = p.get("space") || null;
  const sortText = p.get("sort");
  // A sort that names nothing is no sort, as for a layout this app doesn't know.
  const sort = sortText && readNoteSort(sortText) ? sortText : null;
  if (page === "home" && !q && !layout && !note && !view && !space && !sort)
    return { page: "home", ...none };
  return { page: "notes", ...none, q, layout, note, view, space, sort };
}

/** The address for `route`, leaving out what is empty: the view first, as one reads a link. */
export function hrefOf(route: Pick<Route, "page"> & Partial<Route>): string {
  if (route.page === "docs" && route.doc) return docsPath(route.doc);
  if (route.page !== "notes") return PAGES[route.page];
  const p = new URLSearchParams();
  if (route.view) p.set("view", route.view);
  if (route.q?.trim()) p.set("q", route.q);
  if (route.layout) p.set("layout", route.layout);
  if (route.space) p.set("space", route.space);
  if (route.sort) p.set("sort", route.sort);
  const path = route.note ? notePath(route.note) : PAGES.notes;
  const search = p.toString();
  return search ? `${path}?${search}` : path;
}

/**
 * A click that asks for a new tab or window (a modifier, the middle button): the browser opens the
 * link's address, and the app stays where it is.
 */
export const opensElsewhere = (event: {
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  button: number;
}) => event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0;
