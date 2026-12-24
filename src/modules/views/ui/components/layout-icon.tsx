import {
  KanbanIcon,
  LayoutGridIcon,
  ListTreeIcon,
  ListIcon,
  type LucideIcon,
  Rows3Icon,
  Table2Icon,
} from "lucide-react";

import { isLayout, type Layout } from "@/modules/views/domain/layouts";

const ICONS: Record<Layout, LucideIcon> = {
  list: ListIcon,
  grid: LayoutGridIcon,
  table: Table2Icon,
  board: KanbanIcon,
  sections: Rows3Icon,
  pages: ListTreeIcon,
};

/**
 * A layout's icon, the same in the layout picker and on a view's chip. Nothing for a view that
 * leaves the layout to the device (null), or chose one this app doesn't know.
 */
export function LayoutIcon({ layout }: { layout: string | null }) {
  if (!isLayout(layout)) return null;
  const Icon = ICONS[layout];
  return <Icon />;
}
