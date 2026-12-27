import { ListIcon, SearchIcon } from "lucide-react";

import type { View } from "@/app/ui/helpers/api";
import { hrefOf } from "@/app/ui/helpers/routes";
import { useCount, useViews } from "@/modules/notes/ui/hooks/notes.hook";
import { useListShown, useShowNotes } from "@/modules/notes/ui/hooks/show-notes.hook";
import { useSearchValue } from "@/modules/search/ui/hooks/search.hook";
import { isLayout } from "@/modules/views/domain/layouts";
import { LayoutIcon } from "@/modules/views/ui/components/layout-icon";
import { ViewContextMenu, ViewMenu } from "@/modules/views/ui/components/view-menu";
import { useActiveView } from "@/modules/views/ui/hooks/views.hook";
import { RailGroup } from "@/shared/ui/components/frame/rail-group";
import { RailItem } from "@/shared/ui/components/frame/rail-item";
import { Loading } from "@/shared/ui/components/messages/loading";
import { t } from "@/shared/ui/helpers/lang";
import { useRailGroup } from "@/shared/ui/hooks/rail-group.hook";

const addressOf = (q: string) => hrefOf({ page: "notes", q, layout: null, note: null });

/**
 * Every note, then each saved view with its layout's icon and its menu (rename, change search,
 * layout, duplicate, delete), each with how many notes it finds. The one whose search the list
 * shows now is the current place.
 */
export function RailViews() {
  const { views, answered, stale } = useViews();
  const searching = useSearchValue((s) => s.q.trim() !== "");
  const active = useActiveView();
  const listShown = useListShown();
  const show = useShowNotes();
  const group = useRailGroup("views");
  return (
    <RailGroup label={t.shell.views} count={answered ? views.length : undefined} {...group}>
      <AllNotes current={listShown && !searching} onNavigate={() => show("")} />
      {views.map((v) => (
        <ViewItem
          key={v.id}
          view={v}
          current={listShown && active?.id === v.id}
          onNavigate={() => show(v.query)}
        />
      ))}
      {!answered && !stale && <Loading shape="rail" />}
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
