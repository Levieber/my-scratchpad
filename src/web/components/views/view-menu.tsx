import { CopyIcon, EllipsisIcon, PencilIcon, SearchIcon, Trash2Icon } from "lucide-react";

import { isLayout, type Layout, LAYOUTS } from "@/shared/layouts";
import { Button } from "@/web/components/shell/button";
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuSub,
  MenuSubContent,
  MenuSubTrigger,
  MenuTrigger,
} from "@/web/components/shell/menu";
import { useChooseLayout } from "@/web/hooks/layout.hook";
import {
  changingSearch,
  deletingView,
  isSaving,
  renamingView,
  useActiveView,
  useViewMutations,
} from "@/web/hooks/views.hook";
import type { View } from "@/web/lib/api";

/** What a view's layout is called; null is each device's own choice. */
export const layoutLabel = (layout: string | null) =>
  LAYOUTS.find((l) => l.key === layout)?.label ?? (layout ? layout : "Each device's choice");

/**
 * A view's menu: rename, change its search, how it is shown, duplicate, delete: what `pad` and MCP
 * can do too (docs/clients.md). Delete asks first (view-dialogs.tsx): the rail has no one-click
 * delete.
 */
export function ViewMenu({ view: v }: { view: View }) {
  const { update, duplicate } = useViewMutations();
  const choose = useChooseLayout();
  const inForce = useActiveView()?.id === v.id;
  const setLayout = (layout: Layout | null) => {
    // The view in force shows the layout at once, as the picker does; another just keeps it.
    if (inForce) choose(layout);
    else if (v.layout !== layout) update(v, { layout });
  };
  return (
    <Menu
      onAction={(action) => {
        if (action === "rename") renamingView.set(v);
        else if (action === "search") changingSearch.set(v);
        else if (action === "duplicate") duplicate(v);
        else if (action === "delete") deletingView.set(v);
      }}
    >
      <MenuTrigger
        disabled={isSaving(v)}
        render={
          <Button
            variant="ghost"
            size="icon-xs"
            // As a note's menu: always there on a phone, shown on the row's hover with a mouse.
            className="flex-none text-muted-foreground desktop-mouse:opacity-0 desktop-mouse:group-hover/row:opacity-100 desktop-mouse:focus-visible:opacity-100 desktop-mouse:data-open:opacity-100"
          />
        }
        aria-label={`Options for the view "${v.name}"`}
      >
        <EllipsisIcon />
      </MenuTrigger>
      <MenuContent align="start" className="w-auto min-w-48">
        <MenuItem value="rename">
          <PencilIcon />
          Rename…
        </MenuItem>
        <MenuItem value="search">
          <SearchIcon />
          Change search…
        </MenuItem>
        <MenuSub>
          <MenuSubTrigger>Layout: {layoutLabel(v.layout).toLowerCase()}</MenuSubTrigger>
          <MenuSubContent>
            <MenuRadioGroup
              value={v.layout ?? ""}
              onValueChange={(next) => {
                if (next === "") setLayout(null);
                else if (isLayout(next)) setLayout(next);
              }}
            >
              <MenuRadioItem value="">Each device's choice</MenuRadioItem>
              <MenuSeparator />
              {LAYOUTS.map(({ key, label }) => (
                <MenuRadioItem key={key} value={key}>
                  {label}
                </MenuRadioItem>
              ))}
            </MenuRadioGroup>
          </MenuSubContent>
        </MenuSub>
        <MenuItem value="duplicate">
          <CopyIcon />
          Duplicate
        </MenuItem>
        <MenuSeparator />
        <MenuItem value="delete" destructive>
          <Trash2Icon />
          Delete view…
        </MenuItem>
      </MenuContent>
    </Menu>
  );
}
