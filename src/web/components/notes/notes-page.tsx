import { BookmarkPlusIcon, PlusIcon } from "lucide-react";

import type { Layout } from "@/shared/layouts";
import { useShownLayout } from "@/web/components/notes/note-layout";
import { Notes } from "@/web/components/notes/notes";
import { NotesToolbar } from "@/web/components/notes/notes-toolbar";
import { Page, type PageAction, PageHeader } from "@/web/components/shell/page";
import { RailToggle, useWorkspace } from "@/web/components/shell/workspace-rail";
import { useLayout } from "@/web/hooks/layout.hook";
import { useSearch } from "@/web/hooks/search.hook";
import { startNote } from "@/web/hooks/show-notes.hook";
import { namingView, useActiveView } from "@/web/hooks/views.hook";

/** The layouts read down a column rather than scanned across the canvas. */
const READ: ReadonlySet<Layout> = new Set(["list", "pages"]);

/**
 * The notes on one page: its title (every note, a saved view's name, or a search), what shapes
 * them, then the notes. The title and what shapes them span the canvas (up to `wide`, centred on a
 * large screen) whatever the layout, so switching never moves them; what is read (the list, the
 * pages' tree) keeps a column centred under them, while cards, a table and a board take their width.
 */
export function NotesPage() {
  const { q } = useSearch();
  const view = useActiveView();
  const { railBeside } = useWorkspace();
  const shown = useShownLayout(useLayout().layout);
  const searching = q.trim() !== "";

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
      width="wide"
      bodyWidth={READ.has(shown) ? "list" : undefined}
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
      // Closing a note mounts the list again: it comes back where it was, for the same search.
      keepPlace={`notes ${q}`}
    >
      <Notes />
    </Page>
  );
}
