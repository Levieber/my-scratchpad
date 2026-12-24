import { TABLE_COLUMNS } from "@/modules/views/domain/layouts";
import { NoteLayout, useShownLayout } from "@/web/components/notes/note-layout";
import { useLayout } from "@/web/hooks/layout.hook";
import { useListed } from "@/web/hooks/listed.hook";
import { useSearch } from "@/web/hooks/search.hook";
import { useListOptions } from "@/web/hooks/view-option.hook";
import { useWide } from "@/web/hooks/wide.hook";
import { t } from "@/web/lib/lang";
import { cn } from "@/web/lib/utils";

/** The notes of the search in force, in the layout chosen for it: the notes page's body. */
export function Notes() {
  const listed = useListed();
  const { layout, unknown } = useLayout();
  const options = useListOptions();
  const shown = useShownLayout(layout, options.get("tableNarrow"));
  const { asked, space } = useSearch();
  const wide = useWide();
  const fills = shown === "board" && wide;
  return (
    <nav
      aria-label={t.common.notes}
      data-layout={shown}
      // A board takes the room left on the screen and scrolls in it, in a window tall enough.
      className={cn(fills && "flex min-h-80 flex-1 flex-col")}
    >
      {unknown && (
        <p className="mb-2 text-xs text-muted-foreground" role="note">
          {t.notes.unknownLayout(unknown)}
        </p>
      )}
      <NoteLayout
        layout={layout}
        listed={listed}
        settings={{
          editable: true,
          sections: true,
          roomy: true,
          compact: false,
          columnsInToolbar: true,
          query: asked,
          fills,
          lanes: wide && space === null,
          columns: TABLE_COLUMNS,
          options,
        }}
      />
    </nav>
  );
}
