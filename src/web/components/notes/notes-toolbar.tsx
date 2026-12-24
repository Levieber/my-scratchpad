import type { Layout } from "@/modules/views/domain/layouts";
import { Filters } from "@/web/components/notes/filters";
import { GroupsPicker } from "@/web/components/notes/groups-picker";
import { LayoutPicker } from "@/web/components/notes/layout-picker";
import { PropertiesPicker } from "@/web/components/notes/properties-picker";
import { QueryChips } from "@/web/components/notes/query-chips";
import { QueryProblems } from "@/web/components/notes/query-problems";
import { RecordsSwitch } from "@/web/components/notes/records-switch";
import { SearchBox } from "@/web/components/notes/search-box";
import { SortPicker } from "@/web/components/notes/sort-picker";
import { SpaceTrack } from "@/web/components/notes/space-track";
import { TagChips } from "@/web/components/notes/tag-chips";
import { PageToolbar } from "@/web/components/shell/page";
import { useWorkspace } from "@/web/components/shell/workspace-rail";
import { useLayout } from "@/web/hooks/layout.hook";
import { useSearch } from "@/web/hooks/search.hook";
import { useListOptions } from "@/web/hooks/view-option.hook";
import { t } from "@/web/lib/lang";

/**
 * What shapes the notes: the search first unless the rail beside the page holds it, then the
 * author and Space tracks and the layout; under them the tags, the operators typed in the search
 * and, for a Board or Sections, its groups. Every row wraps, so nothing scrolls sideways at 320 px.
 */
export function NotesToolbar({ shown }: { shown: Layout }) {
  const { railBeside } = useWorkspace();
  const { q } = useSearch();
  const options = useListOptions();
  // Chosen, though a phone may show the list in its place: how it shows there is set from there.
  const table = useLayout().layout === "table";
  return (
    <PageToolbar aria-label={t.notes.filtersAndLayout}>
      {!railBeside && (
        <div className="flex">
          <SearchBox />
        </div>
      )}
      <QueryProblems q={q} />
      <div className="flex flex-wrap items-center gap-2 max-wide:gap-1.5">
        <Filters />
        <SpaceTrack />
        <LayoutPicker className="ml-auto" />
      </div>
      <div className="flex flex-wrap items-center gap-1.5 empty:hidden">
        <TagChips />
        <QueryChips />
        {(shown === "board" || shown === "sections") && (
          <GroupsPicker layout={shown} options={options} />
        )}
        {shown !== "pages" && <PropertiesPicker options={options} layout={shown} table={table} />}
        <SortPicker options={options} />
        <RecordsSwitch />
      </div>
    </PageToolbar>
  );
}
