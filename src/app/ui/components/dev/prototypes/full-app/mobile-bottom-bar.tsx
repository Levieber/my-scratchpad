import {
  FileTextIcon,
  HomeIcon,
  LayersIcon,
  NotebookPenIcon,
  PlusIcon,
  SearchIcon,
  XIcon,
} from "lucide-react";
import { useState } from "react";

import { Badge } from "@/shared/ui/components/content/badge";
import { Button } from "@/shared/ui/components/controls/button";
import { IconButton } from "@/shared/ui/components/controls/icon-button";
import { Dialog, DialogContent, DialogTitle } from "@/shared/ui/components/overlays/dialog";
import { cn } from "@/shared/ui/helpers/utils";

import type { FullNote, OpenTab, ShellRoute } from "./state";
import { NOTE_TEMPLATES } from "./state";

/** Mobile-only thumb-reachable bottom navigation bar + Open Tabs sheet (`max-wide:`). */
export function MobileBottomBar({
  route,
  tabs,
  notes,
  activeNoteId,
  pileCount,
  onNavigate,
  onSelectTab,
  onCloseTab,
  onCloseAll,
  onNewTempNote,
  onNewFromTemplate,
  onOpenCommand,
}: {
  route: ShellRoute;
  tabs: readonly OpenTab[];
  notes: readonly FullNote[];
  activeNoteId: string | null;
  pileCount: number;
  onNavigate: (next: ShellRoute) => void;
  onSelectTab: (id: string) => void;
  onCloseTab: (id: string) => void;
  onCloseAll: () => void;
  onNewTempNote: () => void;
  onNewFromTemplate: (tplId: string) => void;
  onOpenCommand: () => void;
}) {
  const [tabsOpen, setTabsOpen] = useState(false);

  const titleOf = (id: string, temp?: boolean) =>
    notes.find((n) => n.id === id)?.title.trim() || (temp ? "Untitled scratch" : "Untitled note");

  return (
    <>
      <nav
        data-slot="pad-mobile-bar"
        aria-label="Mobile navigation"
        className="grid h-14 flex-none grid-cols-5 items-center border-t border-border bg-rail px-1 wide:hidden"
      >
        <button
          type="button"
          aria-current={route.page === "desk" ? "page" : undefined}
          onClick={() => onNavigate({ page: "desk" })}
          className={cn(
            "flex h-11 flex-col items-center justify-center gap-0.5 rounded-md text-label",
            route.page === "desk" ? "font-semibold text-primary" : "text-muted-foreground",
          )}
        >
          <HomeIcon aria-hidden="true" className="size-4" />
          <span>Desk</span>
        </button>
        <button
          type="button"
          aria-current={route.page === "jot" ? "page" : undefined}
          onClick={() => onNavigate({ page: "jot" })}
          className={cn(
            "flex h-11 flex-col items-center justify-center gap-0.5 rounded-md text-label",
            route.page === "jot" ? "font-semibold text-primary" : "text-muted-foreground",
          )}
        >
          <NotebookPenIcon aria-hidden="true" className="size-4" />
          <span>Jot{pileCount > 0 ? ` (${pileCount})` : ""}</span>
        </button>
        <div className="flex items-center justify-center">
          <Button
            size="sm"
            aria-label="New temporary note"
            className="h-9 rounded-full px-3 shadow-xs"
            onClick={onNewTempNote}
          >
            <PlusIcon aria-hidden="true" className="size-4" />
            <span className="sr-only">New</span>
          </Button>
        </div>
        <button
          type="button"
          onClick={onOpenCommand}
          className="flex h-11 flex-col items-center justify-center gap-0.5 rounded-md text-label text-muted-foreground"
        >
          <SearchIcon aria-hidden="true" className="size-4" />
          <span>Jump</span>
        </button>
        <button
          type="button"
          aria-expanded={tabsOpen}
          onClick={() => setTabsOpen(true)}
          className={cn(
            "flex h-11 flex-col items-center justify-center gap-0.5 rounded-md text-label",
            route.page === "editor" ? "font-semibold text-primary" : "text-muted-foreground",
          )}
        >
          <LayersIcon aria-hidden="true" className="size-4" />
          <span>Tabs ({tabs.length})</span>
        </button>
      </nav>

      <Dialog open={tabsOpen} onOpenChange={setTabsOpen}>
        <DialogContent className="max-w-md gap-3 p-4">
          <div className="flex items-center justify-between gap-2 pr-8">
            <DialogTitle className="text-base font-semibold">Open tabs ({tabs.length})</DialogTitle>
            {tabs.length > 0 && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  onCloseAll();
                  setTabsOpen(false);
                }}
              >
                Close all
              </Button>
            )}
          </div>

          {tabs.length === 0 ? (
            <p className="py-3 text-sm text-muted-foreground">
              No notes open yet. Start a temporary note or pick a template below.
            </p>
          ) : (
            <ul className="flex max-h-64 flex-col gap-1 overflow-y-auto">
              {tabs.map((tab) => {
                const title = titleOf(tab.id, tab.temporary);
                const active = activeNoteId === tab.id;
                return (
                  <li
                    key={tab.id}
                    className={cn(
                      "flex items-center gap-1 rounded-md border px-2 py-1.5",
                      active ? "border-primary/40 bg-muted/70" : "border-border bg-card",
                      tab.temporary && "border-dashed",
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSelectTab(tab.id);
                        setTabsOpen(false);
                      }}
                      className="flex min-w-0 flex-1 items-center gap-2 text-left text-sm"
                    >
                      <FileTextIcon
                        aria-hidden="true"
                        className={cn("size-4 flex-none", active && "text-primary")}
                      />
                      <span className={cn("truncate", tab.preview && "italic")}>{title}</span>
                      {tab.temporary && <Badge variant="outline">Temp</Badge>}
                      {tab.preview && !tab.temporary && <Badge variant="secondary">Preview</Badge>}
                    </button>
                    <IconButton
                      size="icon-sm"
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

          <div className="flex flex-col gap-2 border-t border-border pt-3">
            <Button
              onClick={() => {
                onNewTempNote();
                setTabsOpen(false);
              }}
            >
              <PlusIcon />
              New temporary note
            </Button>
            <div className="flex flex-wrap gap-1.5">
              {NOTE_TEMPLATES.map((tpl) => (
                <Button
                  key={tpl.id}
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    onNewFromTemplate(tpl.id);
                    setTabsOpen(false);
                  }}
                >
                  {tpl.title}
                </Button>
              ))}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
