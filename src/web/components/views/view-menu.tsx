import {
  CopyIcon,
  EllipsisIcon,
  ExternalLinkIcon,
  PencilIcon,
  SearchIcon,
  Trash2Icon,
} from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

import { isLayout, type Layout, LAYOUTS } from "@/shared/layouts";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuTrigger,
} from "@/web/components/shell/context-menu";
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
  RowMenuButton,
} from "@/web/components/shell/menu";
import { useSetViewLayout } from "@/web/hooks/layout.hook";
import {
  changingSearch,
  deletingView,
  isSaving,
  renamingView,
  useViewMutations,
} from "@/web/hooks/views.hook";
import type { View } from "@/web/lib/api";
import { hrefOf } from "@/web/lib/routes";

/** What a view's layout is called; null is each device's own choice. */
export const layoutLabel = (layout: string | null) =>
  LAYOUTS.find((l) => l.key === layout)?.label ?? (layout ? layout : "Each device's choice");

function useViewMenuActions(v: View) {
  const { duplicate } = useViewMutations();
  return (action: string) => {
    if (action === "open-new-tab")
      window.open(
        hrefOf({ page: "notes", q: v.query, layout: null, note: null }),
        "_blank",
        "noopener,noreferrer",
      );
    else if (action === "rename") renamingView.set(v);
    else if (action === "search") changingSearch.set(v);
    else if (action === "duplicate") duplicate(v);
    else if (action === "delete") deletingView.set(v);
  };
}

function ViewMenuItems({ view: v, openInNewTab = false }: { view: View; openInNewTab?: boolean }) {
  const setViewLayout = useSetViewLayout();
  const setLayout = (layout: Layout | null) => setViewLayout(v, layout);
  return (
    <>
      {openInNewTab && (
        <>
          <MenuItem value="open-new-tab">
            <ExternalLinkIcon />
            Open in new tab
          </MenuItem>
          <MenuSeparator />
        </>
      )}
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
    </>
  );
}

/**
 * A view's menu: rename, change its search, how it is shown, duplicate, delete: what `pad` and MCP
 * can do too (docs/clients.md). Delete asks first (view-dialogs.tsx): the rail has no one-click
 * delete.
 */
export function ViewMenu({ view: v }: { view: View }) {
  const onAction = useViewMenuActions(v);
  return (
    <Menu onAction={onAction}>
      <MenuTrigger
        disabled={isSaving(v)}
        render={<RowMenuButton size="icon-xs" className="flex-none" />}
        aria-label={`Options for the view "${v.name}"`}
      >
        <EllipsisIcon />
      </MenuTrigger>
      <MenuContent align="start" className="w-auto min-w-48">
        <ViewMenuItems view={v} />
      </MenuContent>
    </Menu>
  );
}

/**
 * Right-click context menu for a saved view in the workspace rail, sharing `ViewMenu`'s actions
 * and adding "Open in new tab".
 */
export function ViewContextMenu({
  view: v,
  render,
  className,
  children,
}: {
  view: View;
  render?: ComponentProps<typeof ContextMenuTrigger>["render"];
  className?: string;
  children: ReactNode;
}) {
  const onAction = useViewMenuActions(v);
  return (
    <ContextMenu disabled={isSaving(v)} onAction={onAction}>
      <ContextMenuTrigger render={render} className={className}>
        {children}
      </ContextMenuTrigger>
      <ContextMenuContent className="w-auto min-w-48">
        <ViewMenuItems view={v} openInNewTab />
      </ContextMenuContent>
    </ContextMenu>
  );
}
