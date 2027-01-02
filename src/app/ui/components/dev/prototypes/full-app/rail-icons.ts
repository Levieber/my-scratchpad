import {
  FolderTreeIcon,
  KanbanIcon,
  LayoutDashboardIcon,
  LayoutGridIcon,
  LayoutPanelTopIcon,
  ListIcon,
  Rows3Icon,
  TableIcon,
} from "lucide-react";

import type { ViewLayout } from "./state";

export const VIEW_ICON: Record<ViewLayout, typeof ListIcon> = {
  dashboard: LayoutDashboardIcon,
  list: ListIcon,
  grid: LayoutGridIcon,
  masonry: LayoutPanelTopIcon,
  table: TableIcon,
  board: KanbanIcon,
  sections: Rows3Icon,
  pages: FolderTreeIcon,
};
