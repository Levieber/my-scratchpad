import { useListed } from "@/app/ui/hooks/listed.hook";
import { useSearchValue } from "@/modules/search/ui/hooks/search.hook";
import { TABLE_COLUMNS } from "@/modules/views/domain/layouts";
import { NoteLayout, useShownLayout } from "@/modules/views/ui/components/note-layout";
import { useLayout } from "@/modules/views/ui/hooks/layout.hook";
import { useListOptions } from "@/modules/views/ui/hooks/view-option.hook";
import { t } from "@/shared/ui/helpers/lang";
import { cn } from "@/shared/ui/helpers/utils";
import { useWide } from "@/shared/ui/hooks/wide.hook";

/** The notes of the search in force, in the layout chosen for it: the notes page's body. */
export function Notes() {
  const listed = useListed();
  const { layout, unknown } = useLayout();
  const options = useListOptions();
  const shown = useShownLayout(layout, options.get("tableNarrow"));
  const asked = useSearchValue((s) => s.asked);
  const space = useSearchValue((s) => s.space);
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
