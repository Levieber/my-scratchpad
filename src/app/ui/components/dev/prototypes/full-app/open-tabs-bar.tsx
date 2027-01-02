import { FileTextIcon, MoreHorizontalIcon, NotebookPenIcon, PlusIcon, XIcon } from "lucide-react";

import { Button } from "@/shared/ui/components/controls/button";
import { IconButton } from "@/shared/ui/components/controls/icon-button";
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuSeparator,
  MenuTrigger,
} from "@/shared/ui/components/overlays/menu";
import { cn } from "@/shared/ui/helpers/utils";

import { OpenTabsPhoneSwitcher } from "./open-tabs-phone";
import type { FullNote, OpenTab } from "./state";
import { NOTE_TEMPLATES } from "./state";

/** Top open-tabs header (#154) holding "+" New temporary note right beside open tabs. */
export function OpenTabsBar({
  tabs,
  notes,
  activeNoteId,
  onSelectTab,
  onPromoteTab,
  onCloseTab,
  onCloseOthers,
  onCloseAll,
  onNewTempNote,
  onNewFromTemplate,
  onOpenQuickJot,
}: {
  tabs: readonly OpenTab[];
  notes: readonly FullNote[];
  activeNoteId: string | null;
  onSelectTab: (id: string) => void;
  onPromoteTab: (id: string) => void;
  onCloseTab: (id: string) => void;
  onCloseOthers: (id: string) => void;
  onCloseAll: () => void;
  onNewTempNote: () => void;
  onNewFromTemplate: (tplId: string) => void;
  onOpenQuickJot: () => void;
}) {
  const titleOf = (id: string, temp?: boolean) => {
    const found = notes.find((n) => n.id === id);
    if (found?.title.trim()) return found.title;
    return temp ? "Untitled scratch" : "Untitled note";
  };

  return (
    <nav
      data-slot="pad-open-tabs"
      aria-label="Open tabs"
      className="flex h-10 flex-none items-center gap-1 border-b border-border bg-rail px-2"
    >
      <div className="hidden min-w-0 flex-1 items-stretch gap-1 overflow-x-auto wide:flex">
        {tabs.length === 0 ? (
          <span className="self-center px-2 text-xs text-muted-foreground">No open notes</span>
        ) : (
          tabs.map((tab) => {
            const active = activeNoteId === tab.id;
            const title = titleOf(tab.id, tab.temporary);
            return (
              <div
                key={tab.id}
                data-slot="pad-open-tab"
                className={cn(
                  "group relative flex h-8 max-w-52 min-w-28 shrink-0 items-center rounded-md border text-xs transition-colors",
                  active
                    ? "border-border bg-background font-semibold text-foreground shadow-2xs"
                    : "border-transparent text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                  tab.temporary && "border-dashed",
                )}
              >
                <button
                  type="button"
                  aria-current={active ? "page" : undefined}
                  onClick={() => onSelectTab(tab.id)}
                  onDoubleClick={() => onPromoteTab(tab.id)}
                  className="flex min-w-0 flex-1 items-center gap-1.5 px-2 py-1 text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <FileTextIcon
                    aria-hidden="true"
                    className={cn("size-3.5 flex-none", active && "text-primary")}
                  />
                  <span className={cn("truncate", tab.preview && "italic")}>{title}</span>
                  {tab.temporary && (
                    <span className="flex-none rounded-sm bg-muted px-1 text-label font-normal text-muted-foreground">
                      Temp
                    </span>
                  )}
                </button>
                <IconButton
                  size="icon-xs"
                  label={`Close ${title}`}
                  onClick={() => onCloseTab(tab.id)}
                  className={cn(
                    "mr-0.5 flex-none text-muted-foreground hover:text-foreground",
                    !active &&
                      "desktop-mouse:opacity-0 desktop-mouse:group-hover:opacity-100 desktop-mouse:focus-visible:opacity-100",
                  )}
                >
                  <XIcon />
                </IconButton>
              </div>
            );
          })
        )}
      </div>

      <OpenTabsPhoneSwitcher
        tabs={tabs}
        activeNoteId={activeNoteId}
        titleOf={titleOf}
        onSelectTab={onSelectTab}
        onCloseTab={onCloseTab}
        onCloseAll={onCloseAll}
      />

      <div className="flex flex-none items-center gap-1">
        <Button
          size="sm"
          variant="secondary"
          className="h-8 gap-1 px-2 text-xs"
          onClick={onNewTempNote}
        >
          <PlusIcon aria-hidden="true" className="size-3.5" />
          <span className="max-sm:sr-only">New</span>
        </Button>
        <Menu
          onAction={(val) => {
            if (val === "jot") onOpenQuickJot();
            else if (val === "close-others" && activeNoteId) onCloseOthers(activeNoteId);
            else if (val === "close-all") onCloseAll();
            else if (val.startsWith("tpl:")) onNewFromTemplate(val.slice(4));
          }}
        >
          <MenuTrigger
            render={
              <IconButton size="icon-sm" label="Tab and new-note options">
                <MoreHorizontalIcon />
              </IconButton>
            }
          />
          <MenuContent align="end" className="min-w-48">
            <MenuItem value="jot">
              <NotebookPenIcon />
              Quick jot drawer
            </MenuItem>
            <MenuSeparator />
            {NOTE_TEMPLATES.map((tpl) => (
              <MenuItem key={tpl.id} value={`tpl:${tpl.id}`}>
                <FileTextIcon />
                From “{tpl.title}”
              </MenuItem>
            ))}
            {tabs.length > 0 && (
              <>
                <MenuSeparator />
                {activeNoteId && tabs.length > 1 && (
                  <MenuItem value="close-others">Close other tabs</MenuItem>
                )}
                <MenuItem value="close-all">Close all tabs</MenuItem>
              </>
            )}
          </MenuContent>
        </Menu>
      </div>
    </nav>
  );
}
