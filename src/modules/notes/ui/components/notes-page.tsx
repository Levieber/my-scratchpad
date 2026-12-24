import { BookmarkPlusIcon, PlusIcon } from "lucide-react";

import { MissingNoteNotice } from "@/modules/notes/ui/components/missing-note-notice";
import { Notes } from "@/modules/notes/ui/components/notes";
import { NotesToolbar } from "@/modules/notes/ui/components/notes-toolbar";
import { startNote } from "@/modules/notes/ui/hooks/show-notes.hook";
import { useSearch } from "@/modules/search/ui/hooks/search.hook";
import { useShownLayout } from "@/modules/views/ui/components/note-layout";
import { useLayout } from "@/modules/views/ui/hooks/layout.hook";
import { useListOptions } from "@/modules/views/ui/hooks/view-option.hook";
import { namingView, useActiveView } from "@/modules/views/ui/hooks/views.hook";
import { Page, PageHeader } from "@/shared/ui/components/frame/page";
import type { PageAction } from "@/shared/ui/components/frame/page-actions";
import { RailToggle, useWorkspace } from "@/shared/ui/components/frame/workspace-rail";
import { t } from "@/shared/ui/helpers/lang";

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
