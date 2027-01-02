import { SearchIcon } from "lucide-react";
import { useState } from "react";

import { Input } from "@/shared/ui/components/controls/text-input";
import { Dialog, DialogContent, DialogTitle } from "@/shared/ui/components/overlays/dialog";
import { cn } from "@/shared/ui/helpers/utils";

import { buildPaletteItems, type PaletteItem } from "./palette-items";
import type { FullNote, OpenTab, ShellRoute } from "./state";

/** Command palette (#244): jump to tabs, notes, Notebooks, views, pages, or type `>` for actions. */
export function CommandPalette({
  open,
  onOpenChange,
  workspaceId,
  notes,
  tabs,
  activeNote,
  onNavigate,
  onOpenNote,
  onNewTempNote,
  onSaveTempNote,
  onDiscardTempNote,
  onOpenQuickJot,
  onToggleShare,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workspaceId: string;
  notes: readonly FullNote[];
  tabs: readonly OpenTab[];
  activeNote: FullNote | null;
  onNavigate: (next: ShellRoute) => void;
  onOpenNote: (id: string, keep?: boolean) => void;
  onNewTempNote: () => void;
  onSaveTempNote: (id: string) => void;
  onDiscardTempNote: (id: string) => void;
  onOpenQuickJot: () => void;
  onToggleShare: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [activeIdx, setActiveIdx] = useState(0);

  const items = buildPaletteItems({
    query,
    workspaceId,
    notes,
    tabs,
    activeNote,
    onNavigate,
    onOpenNote,
    onNewTempNote,
    onSaveTempNote,
    onDiscardTempNote,
    onOpenQuickJot,
    onToggleShare,
  });

  const safeIdx = Math.min(activeIdx, Math.max(0, items.length - 1));
  const choose = (item: PaletteItem | undefined) => {
    if (!item) return;
    onOpenChange(false);
    setQuery("");
    setActiveIdx(0);
    item.run();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg gap-0 overflow-hidden p-0">
        <DialogTitle className="sr-only">Command palette</DialogTitle>
        <div className="flex items-center gap-2 border-b border-border py-2 pr-10 pl-3">
          <SearchIcon aria-hidden="true" className="size-4 flex-none text-muted-foreground" />
          <Input
            aria-label="Jump to notes, notebooks, or type > for actions"
            className="h-9 flex-1 border-0 bg-transparent px-0 shadow-none focus-visible:ring-0 dark:bg-transparent"
            placeholder="Jump to note, notebook, view… or type > for commands"
            value={query}
            onValueChange={(v) => {
              setQuery(v);
              setActiveIdx(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setActiveIdx((i) => Math.min(items.length - 1, i + 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActiveIdx((i) => Math.max(0, i - 1));
              } else if (e.key === "Enter") {
                e.preventDefault();
                choose(items[safeIdx]);
              }
            }}
          />
          <kbd className="rounded-sm border border-border bg-muted px-1.5 py-0.5 font-mono text-label text-muted-foreground">
            Esc
          </kbd>
        </div>
        <ul aria-label="Command results" className="max-h-80 overflow-y-auto p-1.5">
          {items.length === 0 ? (
            <li className="px-3 py-6 text-center text-xs text-muted-foreground">
              Nothing matches “{query}”.
            </li>
          ) : (
            items.map((item, idx) => (
              <li key={item.id}>
                <button
                  type="button"
                  aria-current={idx === safeIdx ? "true" : undefined}
                  onMouseEnter={() => setActiveIdx(idx)}
                  onClick={() => choose(item)}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-sm",
                    idx === safeIdx ? "bg-muted text-foreground" : "text-muted-foreground",
                  )}
                >
                  <span className="flex-none">{item.icon}</span>
                  <span className="min-w-0 flex-1 truncate font-medium text-foreground">
                    {item.label}
                  </span>
                  {item.meta && (
                    <span className="flex-none text-xs text-muted-foreground">{item.meta}</span>
                  )}
                  <span className="flex-none rounded-sm bg-muted/80 px-1.5 py-0.5 text-label text-muted-foreground">
                    {item.group}
                  </span>
                </button>
              </li>
            ))
          )}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
