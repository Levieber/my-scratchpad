import { ListIcon, SearchIcon } from "lucide-react";

import { isLayout } from "@/shared/layouts";
import { LayoutIcon } from "@/web/components/notes/layout-icon";
import { RailGroup, RailItem } from "@/web/components/shell/rail-item";
import { ViewMenu } from "@/web/components/views/view-menu";
import { useViews } from "@/web/hooks/notes.hook";
import { useSearch } from "@/web/hooks/search.hook";
import { inApp, useListShown, useShowNotes } from "@/web/hooks/show-notes.hook";
import { useActiveView } from "@/web/hooks/views.hook";
import { hrefOf } from "@/web/lib/routes";

const addressOf = (q: string) => hrefOf({ page: "notes", q, layout: null, note: null });

/**
 * Every note, then each saved view with its layout's icon and its menu (rename, change search,
 * layout, duplicate, delete). The one whose search the list shows now is the current place.
 */
export function RailViews() {
  const views = useViews();
  const { q } = useSearch();
  const active = useActiveView();
  const listShown = useListShown();
  const show = useShowNotes();
  return (
    <RailGroup label="Views">
      <RailItem
        href={addressOf("")}
        icon={<ListIcon />}
        current={listShown && !q.trim()}
        onClick={(e) => inApp(e, () => show(""))}
      >
        All notes
      </RailItem>
      {views.map((v) => (
        <RailItem
          key={v.id}
          href={addressOf(v.query)}
          // A view leaving the layout to each device is still a search: its icon says so.
          icon={isLayout(v.layout) ? <LayoutIcon layout={v.layout} /> : <SearchIcon />}
          current={listShown && active?.id === v.id}
          after={<ViewMenu view={v} />}
          onClick={(e) => inApp(e, () => show(v.query))}
        >
          {v.name}
        </RailItem>
      ))}
    </RailGroup>
  );
}
