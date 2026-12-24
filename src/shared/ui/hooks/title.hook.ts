import { useEffect } from "react";

import { APP } from "@/shared/ui/helpers/app-name";

/**
 * Names the tab for as long as the caller is mounted: `title · Scratchpad`, or `title` alone with
 * `bare` (a shared note, whose title is the note's). Always after the app's own name, never after
 * another page's, and taken back only while it is still this one's. The server writes the title
 * of a page it knows before any script runs (app/server/pages.ts); this keeps it right after.
 */
export function useTitle(title: string | undefined, { bare = false } = {}) {
  useEffect(() => {
    if (!title) return undefined;
    const mine = bare ? title : `${title} · ${APP}`;
    document.title = mine;
    return () => {
      if (document.title === mine) document.title = APP;
    };
  }, [title, bare]);
}
