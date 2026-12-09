// The PWA's addresses, read and built in one place: the page (shared/pages.ts) and, on the notes,
// what they show: `?q=…&layout=…&note=…&view=…`. A link or a reload reopens the same view from them.
// Measured against TanStack Router (+28 KB gz, about a fifth of the app): this is all it needed.
import { type Page, pageOf, PAGES } from "@/shared/pages";

export type Route = {
  page: Page;
  /** The search, operators included (shared/query.ts). */
  q: string;
  /** As written: possibly a layout from a newer app, which shows as the list. */
  layout: string | null;
  /** The open note's id. */
  note: string | null;
  /** Saved view id or name from a direct link (`/?view=…` or `/notes?view=…`). */
  view: string | null;
};

const none = { q: "", layout: null, note: null, view: null };

/**
 * What an address says. Notes parameters live on `/notes`, and legacy/direct links on `/`
 * (`/?note=…`, `/?q=…`, `/?view=…`, `/?layout=…`) route to `notes` so bookmarks keep working.
 * Other pages ignore query parameters.
 */
export function routeOf({ pathname, search }: { pathname: string; search: string }): Route {
  const page = pageOf(pathname);
  if (page !== "notes" && page !== "home") return { page, ...none };
  const p = new URLSearchParams(search);
  const q = p.get("q") ?? "";
  const layout = p.get("layout") || null;
  const note = p.get("note") || null;
  const view = p.get("view") || null;
  if (page === "home" && !q && !layout && !note && !view) return { page: "home", ...none };
  return { page: "notes", q, layout, note, view };
}

/** The address for `route`, leaving out what is empty. */
export function hrefOf(route: Omit<Route, "view"> & { view?: string | null }): string {
  if (route.page !== "notes") return PAGES[route.page];
  const p = new URLSearchParams();
  if (route.q.trim()) p.set("q", route.q);
  if (route.layout) p.set("layout", route.layout);
  if (route.note) p.set("note", route.note);
  if (route.view) p.set("view", route.view);
  const search = p.toString();
  return search ? `${PAGES.notes}?${search}` : PAGES.notes;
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
