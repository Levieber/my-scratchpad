import type { Layout } from "@/shared/layouts";
import { Filters } from "@/web/components/notes/filters";
import { GroupByPicker } from "@/web/components/notes/group-by";
import { LayoutPicker } from "@/web/components/notes/layout-picker";
import { QueryChips } from "@/web/components/notes/query-chips";
import { SearchBox } from "@/web/components/notes/search-box";
import { SpaceTrack } from "@/web/components/notes/space-track";
import { TagChips } from "@/web/components/notes/tag-chips";
import { PageToolbar } from "@/web/components/shell/page";
import { useWorkspace } from "@/web/components/shell/workspace-rail";
import { useListOptions } from "@/web/hooks/view-option.hook";
import { readGroupBy } from "@/web/lib/board";
import { readGroupRules, readRowsBy, rulesPatch } from "@/web/lib/groups";

/**
 * What shapes the notes: the search first unless the rail beside the page holds it, then the
 * author and Space tracks and the layout; under them the tags, the operators typed in the search
 * and, for a Board or Sections, its groups. Every row wraps, so nothing scrolls sideways at 320 px.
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
        <SpaceTrack />
        <LayoutPicker className="ml-auto" />
      </div>
      <div className="flex flex-wrap items-center gap-1.5 empty:hidden">
        <TagChips />
        <QueryChips />
        {(shown === "board" || shown === "sections") && <Groups board={shown === "board"} />}
      </div>
    </PageToolbar>
  );
}

/** The groups' picker, for the search in force: kept by its view, as the layout's own. */
function Groups({ board }: { board: boolean }) {
  const options = useListOptions();
  const rules = readGroupRules(options.get("groups"));
  return (
    <GroupByPicker
      value={readGroupBy(options.get("groupBy"))}
      onChange={(next) => options.set("groupBy", next)}
      rules={rules}
      onRulesChange={(next) => options.set("groups", rulesPatch(rules, next))}
      {...(board && {
        rowsBy: readRowsBy(options.get("rowsBy")),
        onRowsByChange: (next: "space" | null) => options.set("rowsBy", next),
      })}
    />
  );
}
