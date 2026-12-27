import { RecordsSwitch } from "@/modules/notes/ui/components/records-switch";
import { SpaceTrack } from "@/modules/notes/ui/components/space-track";
import { TagChips } from "@/modules/properties/ui/components/tag-chips";
import { Filters } from "@/modules/search/ui/components/filters";
import { QueryChips } from "@/modules/search/ui/components/query-chips";
import { QueryProblems } from "@/modules/search/ui/components/query-problems";
import { SearchBox } from "@/modules/search/ui/components/search-box";
import { useSearchValue } from "@/modules/search/ui/hooks/search.hook";
import { GroupsPicker } from "@/modules/views/ui/components/groups-picker";
import { LayoutPicker } from "@/modules/views/ui/components/layout-picker";
import { useShownLayout } from "@/modules/views/ui/components/note-layout";
import { PropertiesPicker } from "@/modules/views/ui/components/properties-picker";
import { SortPicker } from "@/modules/views/ui/components/sort-picker";
import { useLayout } from "@/modules/views/ui/hooks/layout.hook";
import { useListOptions } from "@/modules/views/ui/hooks/view-option.hook";
import { PageToolbar } from "@/shared/ui/components/frame/page";
import { useWorkspace } from "@/shared/ui/components/frame/workspace-rail";
import { t } from "@/shared/ui/helpers/lang";

function SearchQueryProblems() {
  return <QueryProblems q={useSearchValue((s) => s.q)} />;
}

/**
 * What shapes the notes: the search first unless the rail beside the page holds it, then the
 * author and Space tracks and the layout; under them the tags, the operators typed in the search
 * and, for a Board or Sections, its groups. Every row wraps, so nothing scrolls sideways at 320 px.
 */
export function NotesToolbar() {
  const { railBeside } = useWorkspace();
  const options = useListOptions();
  const layout = useLayout().layout;
  const shown = useShownLayout(layout, options.get("tableNarrow"));
  // Chosen, though a phone may show the list in its place: how it shows there is set from there.
  const table = layout === "table";
  return (
    <PageToolbar aria-label={t.notes.filtersAndLayout}>
      {!railBeside && (
        <div className="flex">
          <SearchBox />
        </div>
      )}
      <SearchQueryProblems />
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
