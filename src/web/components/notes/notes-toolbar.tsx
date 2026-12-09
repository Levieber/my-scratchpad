import type { Layout } from "@/shared/layouts";
import { Filters } from "@/web/components/notes/filters";
import { GroupByPicker } from "@/web/components/notes/group-by";
import { LayoutPicker } from "@/web/components/notes/layout-picker";
import { QueryChips } from "@/web/components/notes/query-chips";
import { SearchBox } from "@/web/components/notes/search-box";
import { TagChips } from "@/web/components/notes/tag-chips";
import { PageToolbar } from "@/web/components/shell/page";
import { useWorkspace } from "@/web/components/shell/workspace-rail";
import { useListOptions } from "@/web/hooks/view-option.hook";
import { readGroupBy } from "@/web/lib/board";

/**
 * What shapes the notes: the search first unless the rail beside the page holds it, then the
 * kind and author tracks and the layout; under them the tags, the operators typed in the search
 * and, for a board, its columns. Every row wraps, so nothing scrolls sideways at 320 px.
 */
export function NotesToolbar({ shown }: { shown: Layout }) {
  const { railBeside } = useWorkspace();
  return (
    <PageToolbar aria-label="Filters and layout">
      {!railBeside && (
        <div className="flex">
          <SearchBox />
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Filters />
        <LayoutPicker className="ml-auto" />
      </div>
      <div className="flex flex-wrap items-center gap-1.5 empty:hidden">
        <TagChips />
        <QueryChips />
        {shown === "board" && <BoardColumns />}
      </div>
    </PageToolbar>
  );
}

/** The board's Columns picker, for the search in force: kept by its view, as the board's own. */
function BoardColumns() {
  const options = useListOptions();
  const groupBy = readGroupBy(options.get("groupBy"));
  return (
    <GroupByPicker
      key={JSON.stringify(groupBy)}
      value={groupBy}
      onChange={(next) => options.set("groupBy", next)}
    />
  );
}
