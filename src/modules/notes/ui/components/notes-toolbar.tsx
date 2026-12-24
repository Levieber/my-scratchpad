import { RecordsSwitch } from "@/modules/notes/ui/components/records-switch";
import { SpaceTrack } from "@/modules/notes/ui/components/space-track";
import { TagChips } from "@/modules/properties/ui/components/tag-chips";
import { Filters } from "@/modules/search/ui/components/filters";
import { QueryChips } from "@/modules/search/ui/components/query-chips";
import { QueryProblems } from "@/modules/search/ui/components/query-problems";
import { SearchBox } from "@/modules/search/ui/components/search-box";
import { useSearch } from "@/modules/search/ui/hooks/search.hook";
import type { Layout } from "@/modules/views/domain/layouts";
import { GroupsPicker } from "@/modules/views/ui/components/groups-picker";
import { LayoutPicker } from "@/modules/views/ui/components/layout-picker";
import { PropertiesPicker } from "@/modules/views/ui/components/properties-picker";
import { SortPicker } from "@/modules/views/ui/components/sort-picker";
import { useLayout } from "@/modules/views/ui/hooks/layout.hook";
import { useListOptions } from "@/modules/views/ui/hooks/view-option.hook";
import { PageToolbar } from "@/shared/ui/components/frame/page";
import { useWorkspace } from "@/shared/ui/components/frame/workspace-rail";
import { t } from "@/shared/ui/helpers/lang";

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
