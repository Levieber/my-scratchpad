import { createRef } from "react";
import { flushSync } from "react-dom";

import { currentRoute, navigateCloseNote } from "@/web/hooks/route.hook";
import { session } from "@/web/lib/session";

// The fields shortcuts and buttons move focus to. One note's body; the search boxes as they are
// shown, the page's and, on a phone, the drawer's.
export const bodyRef = createRef<HTMLTextAreaElement>();
const searchBoxes: HTMLInputElement[] = [];

/** A search box's ref callback: while it is shown, Ctrl+K can reach it. */
export function searchBox(input: HTMLInputElement | null): (() => void) | undefined {
  if (!input) return undefined;
  searchBoxes.push(input);
  return () => {
    searchBoxes.splice(searchBoxes.indexOf(input), 1);
  };
}

/** The last search box shown: the drawer's while it is open (it covers the page's). */
export function focusSearch(): boolean {
  const input = searchBoxes.at(-1);
  if (!input) return false;
  input.focus();
  input.select();
  return true;
}

/**
 * A new, empty note with the cursor in its body: rendered first, so the body is there to focus. It
 * goes under the page `parent` if one is given, with optional comma-separated `tags` and a `title`.
 */
export function newNote({ parent = null as string | null, tags = "", title = "" } = {}) {
  const route = currentRoute();
  if (route.page !== "notes" || route.note !== null) navigateCloseNote();
  flushSync(() => session.create("", parent, tags, title));
  bodyRef.current?.focus();
}
