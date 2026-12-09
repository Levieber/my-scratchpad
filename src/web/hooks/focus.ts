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
 * A new note, holding `body`, under the page `parent` if one is given, with optional comma-separated
 * `tags` and the cursor at the end of its body: rendered first, so the body is there to focus.
 */
export function newNote(body = "", parent: string | null = null, tags = "") {
  const route = currentRoute();
  if (route.page !== "notes" || route.note !== null) navigateCloseNote();
  flushSync(() => session.create(body, parent, tags));
  const field = bodyRef.current;
  field?.focus();
  field?.setSelectionRange(body.length, body.length);
}
