import { ListIcon, SearchIcon } from "lucide-react";
import type { MouseEvent } from "react";

import { isLayout } from "@/shared/layouts";
import { LayoutIcon } from "@/web/components/notes/layout-icon";
import { RailGroup, RailItem } from "@/web/components/shell/rail-item";
import { ViewMenu } from "@/web/components/views/view-menu";
import { useCount, useViews } from "@/web/hooks/notes.hook";
import { useSearch } from "@/web/hooks/search.hook";
import { inApp, useListShown, useShowNotes } from "@/web/hooks/show-notes.hook";
import { useActiveView } from "@/web/hooks/views.hook";
import type { View } from "@/web/lib/api";
import { hrefOf } from "@/web/lib/routes";

const addressOf = (q: string) => hrefOf({ page: "notes", q, layout: null, note: null });

/**
 * Every note, then each saved view with its layout's icon and its menu (rename, change search,
 * layout, duplicate, delete), each with how many notes it finds. The one whose search the list
 * shows now is the current place.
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
        count={useCount("")}
        current={listShown && !q.trim()}
        onClick={(e) => inApp(e, () => show(""))}
      >
        All notes
      </RailItem>
      {views.map((v) => (
        <ViewItem
          key={v.id}
          view={v}
          current={listShown && active?.id === v.id}
          onClick={(e) => inApp(e, () => show(v.query))}
        />
      ))}
    </RailGroup>
  );
}

function ViewItem({
  view,
  current,
  onClick,
}: {
  view: View;
  current: boolean;
  onClick: (event: MouseEvent<HTMLAnchorElement>) => void;
}) {
  return (
    <RailItem
      href={addressOf(view.query)}
      // A view leaving the layout to each device is still a search: its icon says so.
      icon={isLayout(view.layout) ? <LayoutIcon layout={view.layout} /> : <SearchIcon />}
      count={useCount(view.query)}
      current={current}
      after={<ViewMenu view={view} />}
      onClick={onClick}
    >
      {view.name}
    </RailItem>
  );
}
