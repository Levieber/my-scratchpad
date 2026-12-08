import { CopyIcon, EllipsisIcon, PencilIcon, SearchIcon, Trash2Icon } from "lucide-react";

import { isLayout, type Layout, LAYOUTS } from "@/shared/layouts";
import { Button } from "@/web/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/web/components/ui/dropdown-menu";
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
import { cn } from "@/web/lib/utils";

/** What a view's layout is called; null is each device's own choice. */
export const layoutLabel = (layout: string | null) =>
  LAYOUTS.find((l) => l.key === layout)?.label ?? (layout ? layout : "Each device's choice");

/**
 * A view's menu: rename, change its search, how it is shown, duplicate, delete: what `pad` and MCP
 * can do too (docs/clients.md). Delete asks first (view-dialogs.tsx): a chip has no one-click
 * delete.
 */
export function ViewMenu({ view: v, active }: { view: View; active: boolean }) {
  const { update, duplicate } = useViewMutations();
  const choose = useChooseLayout();
  const inForce = useActiveView()?.id === v.id;
  const setLayout = (layout: Layout | null) => {
    // The view in force shows the layout at once, as the picker does; another just keeps it.
    if (inForce) choose(layout);
    else if (v.layout !== layout) update(v, { layout });
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={isSaving(v)}
        render={
          <Button
            variant="ghost"
            size="icon-xs"
            className={cn(
              "-ml-1 rounded-full text-muted-foreground hover:bg-transparent",
              active && "text-background hover:text-background",
            )}
          />
        }
        aria-label={`Options for the view "${v.name}"`}
      >
        <EllipsisIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-auto min-w-48">
        <DropdownMenuItem onClick={() => renamingView.set(v)}>
          <PencilIcon />
          Rename…
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => changingSearch.set(v)}>
          <SearchIcon />
          Change search…
        </DropdownMenuItem>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            Layout: {layoutLabel(v.layout).toLowerCase()}
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            <DropdownMenuRadioGroup
              value={v.layout ?? ""}
              onValueChange={(next) => {
                if (next === "") setLayout(null);
                else if (isLayout(next)) setLayout(next);
              }}
            >
              <DropdownMenuRadioItem value="">Each device's choice</DropdownMenuRadioItem>
              <DropdownMenuSeparator />
              {LAYOUTS.map(({ key, label }) => (
                <DropdownMenuRadioItem key={key} value={key}>
                  {label}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuItem onClick={() => duplicate(v)}>
          <CopyIcon />
          Duplicate
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onClick={() => deletingView.set(v)}>
          <Trash2Icon />
          Delete view…
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
