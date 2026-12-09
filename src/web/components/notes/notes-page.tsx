import { BookmarkPlusIcon, PlusIcon } from "lucide-react";
import { useLayoutEffect, useRef } from "react";

import { useShownLayout } from "@/web/components/notes/note-layout";
import { Notes } from "@/web/components/notes/notes";
import { NotesToolbar } from "@/web/components/notes/notes-toolbar";
import { Page, type PageAction, PageHeader } from "@/web/components/shell/page";
import { RailToggle, useWorkspace } from "@/web/components/shell/workspace-rail";
import { useLayout } from "@/web/hooks/layout.hook";
import { useSearch } from "@/web/hooks/search.hook";
import { startNote } from "@/web/hooks/show-notes.hook";
import { namingView, useActiveView } from "@/web/hooks/views.hook";

// Where the list was scrolled to, and for which search. A note takes the canvas in the list's place,
// so closing it mounts the list again: it comes back where it was rather than at the top.
let left = { q: "", top: 0 };

function useKeptScroll(q: string) {
  const body = useRef<HTMLDivElement>(null);
  const search = useRef(q);
  useLayoutEffect(() => {
    search.current = q;
  }, [q]);
  useLayoutEffect(() => {
    const el = body.current;
    if (!el) return undefined;
    if (left.q === search.current) el.scrollTop = left.top;
    return () => {
      left = { q: search.current, top: el.scrollTop };
    };
  }, []);
  return body;
}

/**
 * The notes on one page: its title (every note, a saved view's name, or a search), what shapes
 * them, then the notes. A list keeps a reading column; cards, a table, a board and the pages'
 * tree take the canvas.
 */
export function NotesPage() {
  const { q } = useSearch();
  const view = useActiveView();
  const { railBeside } = useWorkspace();
  const shown = useShownLayout(useLayout().layout);
  const searching = q.trim() !== "";
  const body = useKeptScroll(q);

  // New is the rail's while it is beside the page: one primary action on the screen either way.
  const actions: PageAction[] = [
    ...(searching && !view
      ? [{ value: "save", label: "Save view", icon: <BookmarkPlusIcon /> }]
      : []),
    ...(railBeside
      ? []
      : [{ value: "new", label: "New", icon: <PlusIcon />, primary: true, keys: "Ctrl+Alt+N" }]),
  ];
  return (
    <Page
      width={shown === "list" ? "list" : "full"}
      header={
        <PageHeader
          title={view ? view.name : searching ? "Search" : "All notes"}
          leading={<RailToggle />}
          actions={actions}
          onAction={(action) => {
            if (action === "save") namingView.set(true);
            else if (action === "new") startNote();
          }}
        />
      }
      toolbar={<NotesToolbar shown={shown} />}
      bodyRef={body}
    >
      <Notes />
    </Page>
  );
}
