import { EllipsisIcon, ExternalLinkIcon, PinIcon, Share2Icon, Trash2Icon } from "lucide-react";
import { useState } from "react";

import { OverlayModalsCard } from "@/app/ui/components/dev/sections/overlay-modals";
import { ShowcaseCard, StateRow } from "@/app/ui/components/dev/workbench-frame";
import { Button } from "@/shared/ui/components/controls/button";
import { FormField } from "@/shared/ui/components/controls/form-field";
import { Input } from "@/shared/ui/components/controls/text-input";
import { PageSection } from "@/shared/ui/components/frame/page";
import {
  ContextMenu,
  ContextMenuCheckboxItem,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuRadioGroup,
  ContextMenuRadioItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from "@/shared/ui/components/overlays/context-menu";
import {
  Menu,
  MenuCheckboxItem,
  MenuContent,
  MenuItem,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuSub,
  MenuSubContent,
  MenuSubTrigger,
  MenuTrigger,
  MoreActionsTrigger,
  RowMenuButton,
} from "@/shared/ui/components/overlays/menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/ui/components/overlays/popover";

export function OverlaysSection() {
  const [refFlag, setRefFlag] = useState(true);
  const [column, setColumn] = useState("doing");
  const [lastAction, setLastAction] = useState("none");

  return (
    <PageSection
      id="overlays"
      title="Overlays & feedback"
      description="Menus, popovers, dialogs, destructive confirmations, right-hand drawers, and toasts."
    >
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ShowcaseCard title="Menu & Popover" note={`last action: ${lastAction}`}>
          <StateRow label="Menu with checkbox, submenu & destructive item">
            <Menu onAction={setLastAction}>
              <MenuTrigger render={<Button variant="outline" />}>Open menu</MenuTrigger>
              <MenuContent align="start">
                <MenuItem value="pin">
                  <PinIcon />
                  Pin note
                </MenuItem>
                <MenuItem value="share">
                  <Share2Icon />
                  Share
                </MenuItem>
                <MenuCheckboxItem value={refFlag} onValueChange={setRefFlag}>
                  Mark as reference
                </MenuCheckboxItem>
                <MenuSub>
                  <MenuSubTrigger>Move to column</MenuSubTrigger>
                  <MenuSubContent>
                    <MenuRadioGroup value={column} onValueChange={setColumn}>
                      <MenuRadioItem value="todo">To do</MenuRadioItem>
                      <MenuRadioItem value="doing">In progress</MenuRadioItem>
                      <MenuRadioItem value="done">Done</MenuRadioItem>
                    </MenuRadioGroup>
                  </MenuSubContent>
                </MenuSub>
                <MenuItem value="disabled" disabled>
                  Unavailable action
                </MenuItem>
                <MenuSeparator />
                <MenuItem value="delete" destructive>
                  <Trash2Icon />
                  Delete note
                </MenuItem>
              </MenuContent>
            </Menu>

            <Menu onAction={setLastAction}>
              <MoreActionsTrigger />
              <MenuContent align="end">
                <MenuItem value="duplicate">Duplicate</MenuItem>
                <MenuItem value="delete-overflow" destructive>
                  Delete
                </MenuItem>
              </MenuContent>
            </Menu>

            <Menu onAction={setLastAction}>
              <MenuTrigger
                render={
                  <RowMenuButton
                    size="icon-sm"
                    aria-label="Sample row options"
                    className="desktop-mouse:opacity-100"
                  />
                }
              >
                <EllipsisIcon />
              </MenuTrigger>
              <MenuContent align="end">
                <MenuItem value="row-open">Open</MenuItem>
              </MenuContent>
            </Menu>
          </StateRow>

          <StateRow label="Context menu (right-click, Shift+right-click for native)">
            <ContextMenu onAction={setLastAction}>
              <ContextMenuTrigger className="w-full rounded-lg border border-dashed border-border bg-muted/40 px-3 py-2 text-caption text-muted-foreground">
                Right-click anywhere on this surface
              </ContextMenuTrigger>
              <ContextMenuContent className="w-auto min-w-44">
                <ContextMenuItem value="ctx-open-tab">
                  <ExternalLinkIcon />
                  Open in new tab
                </ContextMenuItem>
                <ContextMenuSeparator />
                <ContextMenuItem value="ctx-pin">
                  <PinIcon />
                  Pin note
                </ContextMenuItem>
                <ContextMenuCheckboxItem value={refFlag} onValueChange={setRefFlag}>
                  Mark as reference
                </ContextMenuCheckboxItem>
                <ContextMenuSub>
                  <ContextMenuSubTrigger>Move to column</ContextMenuSubTrigger>
                  <ContextMenuSubContent>
                    <ContextMenuRadioGroup value={column} onValueChange={setColumn}>
                      <ContextMenuRadioItem value="todo">To do</ContextMenuRadioItem>
                      <ContextMenuRadioItem value="doing">In progress</ContextMenuRadioItem>
                      <ContextMenuRadioItem value="done">Done</ContextMenuRadioItem>
                    </ContextMenuRadioGroup>
                  </ContextMenuSubContent>
                </ContextMenuSub>
                <ContextMenuSeparator />
                <ContextMenuItem value="ctx-delete" destructive>
                  <Trash2Icon />
                  Delete note
                </ContextMenuItem>
              </ContextMenuContent>
            </ContextMenu>
          </StateRow>

          <StateRow label="Popover">
            <Popover>
              <PopoverTrigger render={<Button variant="outline" />}>Open popover</PopoverTrigger>
              <PopoverContent align="start" aria-label="Sample popover" className="w-64 gap-2 p-3">
                <FormField label="Quick tag">
                  <Input placeholder="#planning" />
                </FormField>
              </PopoverContent>
            </Popover>
          </StateRow>
        </ShowcaseCard>

        <OverlayModalsCard />
      </div>
    </PageSection>
  );
}
