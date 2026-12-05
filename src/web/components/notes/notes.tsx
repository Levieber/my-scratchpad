import { TABLE_COLUMNS } from "@/shared/layouts";
import { NoteLayout, useShownLayout } from "@/web/components/notes/note-layout";
import { useLayout } from "@/web/hooks/layout.hook";
import { useListed } from "@/web/hooks/listed.hook";
import { useSearch } from "@/web/hooks/search.hook";
import { useViewOptions } from "@/web/hooks/view-option.hook";
import { useActiveView } from "@/web/hooks/views.hook";

/** The notes of the search in force, in the layout chosen for it. */
export function Notes({
  beside,
}: {
  /** Beside the editor rather than the whole screen. */ beside: boolean;
}) {
  const listed = useListed();
  const { layout, unknown } = useLayout();
  const shown = useShownLayout(layout, beside);
  const options = useViewOptions(useSearch().q, useActiveView());
  return (
    <nav className="min-h-0 flex-1 scroll-column" aria-label="Notes" data-layout={shown}>
      {unknown && !beside && (
        <p className="mx-2.5 mb-2 text-xs text-muted-foreground" role="note">
          This view is shown as “{unknown}” in a newer version of the app: update to see it. Here it
          is a list.
        </p>
      )}
      <NoteLayout
        layout={layout}
        listed={listed}
        beside={beside}
        settings={{
          editable: true,
          sections: true,
          roomy: !beside,
          compact: false,
          columns: TABLE_COLUMNS,
          options,
        }}
      />
    </nav>
  );
}
