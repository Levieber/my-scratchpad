import { BookmarkPlusIcon, PlusIcon } from "lucide-react";

import { MissingNoteNotice } from "@/web/components/notes/missing-note-notice";
import { useShownLayout } from "@/web/components/notes/note-layout";
import { Notes } from "@/web/components/notes/notes";
import { NotesToolbar } from "@/web/components/notes/notes-toolbar";
import { Page, PageHeader } from "@/web/components/shell/page";
import type { PageAction } from "@/web/components/shell/page-actions";
import { RailToggle, useWorkspace } from "@/web/components/shell/workspace-rail";
import { useLayout } from "@/web/hooks/layout.hook";
import { useSearch } from "@/web/hooks/search.hook";
import { startNote } from "@/web/hooks/show-notes.hook";
import { useListOptions } from "@/web/hooks/view-option.hook";
import { namingView, useActiveView } from "@/web/hooks/views.hook";
import { t } from "@/web/lib/lang";

/**
 * The notes on one page: its title (every note, a saved view's name, or a search), what shapes
 * them, then the notes. All three span the full canvas beside the rail (`wide`) in every layout:
 * switching never moves the title or the controls, and every layout stretches across large screens.
 */
export function NotesPage() {
  const { q } = useSearch();
  const view = useActiveView();
  const { railBeside } = useWorkspace();
  const options = useListOptions();
  const shown = useShownLayout(useLayout().layout, options.get("tableNarrow"));
  const searching = q.trim() !== "";

  // New is the rail's while it is beside the page: one primary action on the screen either way.
  const actions: PageAction[] = [
    ...(searching && !view
      ? [{ value: "save", label: t.notes.saveView, icon: <BookmarkPlusIcon /> }]
      : []),
    ...(railBeside
      ? []
      : [
          {
            value: "new",
            label: t.common.new,
            icon: <PlusIcon />,
            primary: true,
            keys: "Ctrl+Alt+N",
          },
        ]),
  ];
  return (
    <Page
      width="wide"
      header={
        <PageHeader
          title={view ? view.name : searching ? t.common.search : t.notes.allNotes}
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
      <MissingNoteNotice />
      <Notes />
    </Page>
  );
}
