import { ArrowLeftIcon, HistoryIcon, Link2Icon, PinIcon, SaveIcon, Trash2Icon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import type { LedgerEntry } from "@/app/ui/components/dev/prototypes/finances-data";
import { COVER_SPINE } from "@/app/ui/components/dev/prototypes/stationery-tokens";
import { Button } from "@/shared/ui/components/controls/button";
import { Tabs, TabsList, TabsTrigger } from "@/shared/ui/components/controls/tabs";
import { Input, Textarea } from "@/shared/ui/components/controls/text-input";
import { Page, PageHeader } from "@/shared/ui/components/frame/page";
import { RailToggle } from "@/shared/ui/components/frame/workspace-rail";
import { cn } from "@/shared/ui/helpers/utils";

import {
  EditorBreadcrumbs,
  EditorHistoryPanel,
  EditorLinksFooter,
  EditorMetaStrip,
  EditorTempBanner,
} from "./editor-banners";
import { EditorReadPane } from "./editor-read-pane";
import type { FullNote } from "./state";

/** Real note editor chrome: breadcrumbs, inline title, Read/Write tabs, Share, History, and Temp save/discard. */
export function EditorScreen({
  note,
  allNotes,
  ledger,
  isShared,
  onBack,
  onOpenNote,
  onOpenNotebook,
  onUpdateNote,
  onSaveTemp,
  onDiscardTemp,
  onDeleteNote,
  onToggleShare,
  onStickToDesk,
}: {
  note: FullNote;
  allNotes: readonly FullNote[];
  ledger: readonly LedgerEntry[];
  isShared: boolean;
  onBack: () => void;
  onOpenNote: (id: string, keep?: boolean) => void;
  onOpenNotebook: (space: FullNote["space"]) => void;
  onUpdateNote: (id: string, patch: Partial<FullNote>) => void;
  onSaveTemp: (id: string, space: FullNote["space"]) => void;
  onDiscardTemp: (id: string) => void;
  onDeleteNote: (id: string) => void;
  onToggleShare: (id: string) => void;
  onStickToDesk: (note: FullNote) => void;
}) {
  const [mode, setMode] = useState<"read" | "write">(note.temporary ? "write" : "read");
  const [showHistory, setShowHistory] = useState(false);
  const [saveSpace, setSaveSpace] = useState<FullNote["space"]>(note.space);
  const parent = note.parentId ? (allNotes.find((n) => n.id === note.parentId) ?? null) : null;
  const subpages = allNotes.filter((n) => n.parentId === note.id && !n.temporary);
  const stamp = note.temporary ? "Unsaved" : "Just now";

  const toggleLineCheck = (lineIndex: number) => {
    const lines = note.body.split("\n");
    const line = lines[lineIndex] ?? "";
    if (line.startsWith("- [ ] ")) lines[lineIndex] = line.replace("- [ ] ", "- [x] ");
    else if (line.startsWith("- [x] ")) lines[lineIndex] = line.replace("- [x] ", "- [ ] ");
    onUpdateNote(note.id, { body: lines.join("\n"), updated: stamp });
  };

  const openByTitle = (title: string) => {
    const found = allNotes.find((n) => n.title.toLowerCase() === title.toLowerCase());
    if (found) onOpenNote(found.id, false);
    else toast(`No note named “${title}” yet`);
  };

  return (
    <Page
      width="wide"
      header={
        <PageHeader
          leading={
            <div className="flex items-center gap-1">
              <RailToggle />
              <Button size="sm" variant="ghost" onClick={onBack}>
                <ArrowLeftIcon />
                Back
              </Button>
            </div>
          }
          title={note.title || (note.temporary ? "Untitled scratch" : "Untitled note")}
          actions={
            note.temporary
              ? [
                  {
                    value: "save",
                    label: "Save note",
                    short: "Save",
                    icon: <SaveIcon />,
                    primary: true,
                  },
                  { value: "discard", label: "Discard", short: "Discard", icon: <Trash2Icon /> },
                ]
              : [
                  { value: "stick", label: "Stick to Desk", short: "Stick", icon: <PinIcon /> },
                  {
                    value: "share",
                    label: isShared ? "Shared" : "Share",
                    short: "Share",
                    icon: <Link2Icon />,
                  },
                  { value: "history", label: "History", short: "History", icon: <HistoryIcon /> },
                  { value: "delete", label: "Move to Trash", short: "Trash", icon: <Trash2Icon /> },
                ]
          }
          onAction={(a) => {
            if (a === "save") onSaveTemp(note.id, saveSpace);
            else if (a === "discard") onDiscardTemp(note.id);
            else if (a === "stick") onStickToDesk(note);
            else if (a === "share") {
              onToggleShare(note.id);
              toast(isShared ? "Stopped sharing note" : "Copied share link");
            } else if (a === "history") setShowHistory((v) => !v);
            else onDeleteNote(note.id);
          }}
        />
      }
    >
      <EditorBreadcrumbs
        note={note}
        parent={parent}
        isShared={isShared}
        onOpenNotebook={onOpenNotebook}
        onOpenNote={onOpenNote}
      />

      {note.temporary && (
        <EditorTempBanner
          saveSpace={saveSpace}
          onSaveSpaceChange={setSaveSpace}
          onSave={() => onSaveTemp(note.id, saveSpace)}
          onDiscard={() => onDiscardTemp(note.id)}
        />
      )}
      {showHistory && !note.temporary && (
        <EditorHistoryPanel note={note} onClose={() => setShowHistory(false)} />
      )}

      <div
        data-slot="pad-editor-sheet"
        className={cn(
          "flex flex-col overflow-hidden rounded-lg border border-border border-l-4 bg-card shadow-xs",
          COVER_SPINE[note.tone],
        )}
      >
        <div className="flex flex-wrap items-center gap-2 border-b border-border bg-muted/20 px-4 py-2">
          <Input
            aria-label="Note title"
            className="min-w-44 flex-1 border-transparent bg-transparent px-1 font-semibold shadow-none dark:bg-transparent"
            value={note.title}
            placeholder={note.temporary ? "Untitled scratch…" : "Untitled note"}
            onValueChange={(title) => onUpdateNote(note.id, { title, updated: stamp })}
          />
          <Tabs<"read" | "write"> value={mode} onValueChange={setMode}>
            <TabsList>
              <TabsTrigger value="read">Read</TabsTrigger>
              <TabsTrigger value="write">Write</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>

        <EditorMetaStrip note={note} />

        {mode === "write" ? (
          <div className="p-4">
            <Textarea
              aria-label="Note markdown body"
              rows={12}
              className="min-h-64 border-0 bg-transparent p-0 leading-7 shadow-none focus-visible:ring-0"
              value={note.body}
              placeholder="Write anything… or discard when you’re done."
              onValueChange={(body) => onUpdateNote(note.id, { body, updated: stamp })}
            />
          </div>
        ) : (
          <EditorReadPane
            note={note}
            ledger={ledger}
            onToggleLineCheck={toggleLineCheck}
            onOpenByTitle={openByTitle}
            onOpenFinances={() => onOpenNotebook("Money")}
            onAppendLog={(line) =>
              onUpdateNote(note.id, { body: `Now [You] — ${line}\n${note.body}`, updated: stamp })
            }
          />
        )}

        <EditorLinksFooter
          subpages={subpages}
          backlinks={note.backlinks}
          onOpenNote={onOpenNote}
          onOpenByTitle={openByTitle}
        />
      </div>
    </Page>
  );
}
