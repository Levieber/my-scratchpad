import { EllipsisIcon, PinIcon, Share2Icon, Trash2Icon } from "lucide-react";
import { useState } from "react";

import { OverlayModalsCard } from "@/web/components/dev/sections/overlay-modals";
import { ShowcaseCard, StateRow } from "@/web/components/dev/workbench-frame";
import { Button } from "@/web/components/shell/button";
import { FormField } from "@/web/components/shell/form-field";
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
} from "@/web/components/shell/menu";
import { PageSection } from "@/web/components/shell/page";
import { Popover, PopoverContent, PopoverTrigger } from "@/web/components/shell/popover";
import { Input } from "@/web/components/shell/text-input";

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
