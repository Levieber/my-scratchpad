import { ListIcon, SearchIcon } from "lucide-react";

import { isLayout } from "@/shared/layouts";
import { LayoutIcon } from "@/web/components/notes/layout-icon";
import { Loading } from "@/web/components/shell/loading";
import { RailGroup } from "@/web/components/shell/rail-group";
import { RailItem } from "@/web/components/shell/rail-item";
import { ViewContextMenu, ViewMenu } from "@/web/components/views/view-menu";
import { useCount, useViews, useViewsAnswered } from "@/web/hooks/notes.hook";
import { useRailGroup } from "@/web/hooks/rail-group.hook";
import { useSearch } from "@/web/hooks/search.hook";
import { useListShown, useShowNotes } from "@/web/hooks/show-notes.hook";
import { useActiveView } from "@/web/hooks/views.hook";
import type { View } from "@/web/lib/api";
import { t } from "@/web/lib/lang";
import { hrefOf } from "@/web/lib/routes";

const addressOf = (q: string) => hrefOf({ page: "notes", q, layout: null, note: null });

/**
 * Every note, then each saved view with its layout's icon and its menu (rename, change search,
 * layout, duplicate, delete), each with how many notes it finds. The one whose search the list
 * shows now is the current place.
 */
export function RailViews() {
  const views = useViews();
  const answered = useViewsAnswered();
  const { q } = useSearch();
  const active = useActiveView();
  const listShown = useListShown();
  const show = useShowNotes();
  const group = useRailGroup("views");
  return (
    <RailGroup label={t.shell.views} count={answered ? views.length : undefined} {...group}>
      <AllNotes current={listShown && !q.trim()} onNavigate={() => show("")} />
      {views.map((v) => (
        <ViewItem
          key={v.id}
          view={v}
          current={listShown && active?.id === v.id}
          onNavigate={() => show(v.query)}
        />
      ))}
      {!answered && <Loading className="px-2 py-1" />}
    </RailGroup>
  );
}

// Of its own, as each view's is, so a collapsed group counts nothing.
function AllNotes({ current, onNavigate }: { current: boolean; onNavigate: () => void }) {
  return (
    <RailItem
      href={addressOf("")}
      icon={<ListIcon />}
      count={useCount("")}
      current={current}
      onNavigate={onNavigate}
    >
      {t.notes.allNotes}
    </RailItem>
  );
}

function ViewItem({
  view,
  current,
  onNavigate,
}: {
  view: View;
  current: boolean;
  onNavigate: () => void;
}) {
  return (
    <ViewContextMenu view={view} className="min-w-0">
      <RailItem
        href={addressOf(view.query)}
        // A view leaving the layout to each device is still a search: its icon says so.
        icon={isLayout(view.layout) ? <LayoutIcon layout={view.layout} /> : <SearchIcon />}
        count={useCount(view.query)}
        current={current}
        after={<ViewMenu view={view} />}
        onNavigate={onNavigate}
      >
        {view.name}
      </RailItem>
    </ViewContextMenu>
  );
}
