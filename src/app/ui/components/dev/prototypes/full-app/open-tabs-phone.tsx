import { LayersIcon, XIcon } from "lucide-react";

import { Badge } from "@/shared/ui/components/content/badge";
import { Button } from "@/shared/ui/components/controls/button";
import { IconButton } from "@/shared/ui/components/controls/icon-button";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/ui/components/overlays/popover";
import { cn } from "@/shared/ui/helpers/utils";

import type { OpenTab } from "./state";

export function OpenTabsPhoneSwitcher({
  tabs,
  activeNoteId,
  titleOf,
  onSelectTab,
  onCloseTab,
  onCloseAll,
}: {
  tabs: readonly OpenTab[];
  activeNoteId: string | null;
  titleOf: (id: string, temp?: boolean) => string;
  onSelectTab: (id: string) => void;
  onCloseTab: (id: string) => void;
  onCloseAll: () => void;
}) {
  return (
    <div className="flex min-w-0 flex-1 items-center gap-1.5 wide:hidden">
      <Popover>
        <PopoverTrigger
          render={
            <Button size="sm" variant="outline" className="h-8 gap-1.5 px-2 text-xs">
              <LayersIcon aria-hidden="true" className="size-3.5" />
              <span>Open tabs</span>
              <Badge variant="secondary" className="px-1.5 py-0 text-label">
                {tabs.length}
              </Badge>
            </Button>
          }
        />
        <PopoverContent aria-label="Open tabs" align="start" className="w-72 max-w-[92vw] p-2">
          <div className="flex items-center justify-between border-b border-border px-1 pb-1.5">
            <span className="text-xs font-semibold">Open tabs ({tabs.length})</span>
            {tabs.length > 0 && (
              <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={onCloseAll}>
                Close all
              </Button>
            )}
          </div>
          {tabs.length === 0 ? (
            <p className="px-2 py-3 text-xs text-muted-foreground">
              No notes open. Tap + to start a temporary scratch note.
            </p>
          ) : (
            <ul className="mt-1 flex max-h-64 flex-col gap-0.5 overflow-y-auto">
              {tabs.map((tab) => {
                const title = titleOf(tab.id, tab.temporary);
                const active = activeNoteId === tab.id;
                return (
                  <li key={tab.id} className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onSelectTab(tab.id)}
                      className={cn(
                        "flex min-w-0 flex-1 items-center gap-1.5 rounded-md px-2 py-1.5 text-left text-xs",
                        active ? "bg-muted font-semibold" : "hover:bg-muted/60",
                      )}
                    >
                      <span className={cn("truncate", tab.preview && "italic")}>{title}</span>
                      {tab.temporary && <Badge variant="outline">Temp</Badge>}
                      {tab.preview && !tab.temporary && <Badge variant="secondary">Preview</Badge>}
                    </button>
                    <IconButton
                      size="icon-xs"
                      label={`Close ${title}`}
                      onClick={() => onCloseTab(tab.id)}
                    >
                      <XIcon />
                    </IconButton>
                  </li>
                );
              })}
            </ul>
          )}
        </PopoverContent>
      </Popover>
    </div>
  );
}
