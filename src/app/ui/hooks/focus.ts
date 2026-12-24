import { createRef } from "react";
import { flushSync } from "react-dom";

import { currentRoute, navigateCloseNote } from "@/app/ui/hooks/route.hook";
import { session } from "@/modules/editor/ui/helpers/session";

// The fields shortcuts and buttons move focus to. One note's body; the search boxes as they are
// shown, the page's and, on a phone, the drawer's.
export const bodyRef = createRef<HTMLTextAreaElement>();
const searchBoxes: HTMLInputElement[] = [];

/** A search box's ref callback: while it is shown, Ctrl+K can reach it. */
export function searchBox(input: HTMLInputElement | null): (() => void) | undefined {
  if (!input) return undefined;
  searchBoxes.push(input);
  return () => {
    const i = searchBoxes.indexOf(input);
    if (i !== -1) searchBoxes.splice(i, 1);
  };
}

/** The drawer's search box while it is open (it covers the page's), else the last one shown. */
export function focusSearch(): boolean {
  const input =
    searchBoxes.findLast((el) => el.closest("[role=dialog]") !== null) ?? searchBoxes.at(-1);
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
