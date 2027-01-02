import {
  ArrowLeftIcon,
  Link2Icon,
  PinIcon,
  SlidersHorizontalIcon,
  TagIcon,
  Trash2Icon,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import type { LedgerEntry } from "@/app/ui/components/dev/prototypes/finances-data";
import { COVER_SPINE } from "@/app/ui/components/dev/prototypes/stationery-tokens";
import { Badge } from "@/shared/ui/components/content/badge";
import { ChipButton } from "@/shared/ui/components/content/chip";
import { MetaBadge } from "@/shared/ui/components/content/meta-badge";
import { Button } from "@/shared/ui/components/controls/button";
import { Input, Textarea } from "@/shared/ui/components/controls/text-input";
import { Page, PageHeader } from "@/shared/ui/components/frame/page";
import { RailToggle } from "@/shared/ui/components/frame/workspace-rail";
import { cn } from "@/shared/ui/helpers/utils";

import { EditorReadPane } from "./editor-read-pane";
import { EditorStyleToolbar, FONT_CLASS, PAPER_BG } from "./editor-toolbar";
import type { AppCustomization, FullNote } from "./state";

export function EditorScreen({
  note,
  allNotes,
  ledger,
  custom,
  onCustomChange,
  onBack,
  onOpenNote,
  onOpenFinances,
  onUpdateNote,
  onDeleteNote,
  onStickToDesk,
}: {
  note: FullNote;
  allNotes: readonly FullNote[];
  ledger: readonly LedgerEntry[];
  custom: AppCustomization;
  onCustomChange: (patch: Partial<AppCustomization>) => void;
  onBack: () => void;
  onOpenNote: (id: string) => void;
  onOpenFinances: () => void;
  onUpdateNote: (id: string, patch: Partial<FullNote>) => void;
  onDeleteNote: (id: string) => void;
  onStickToDesk: (note: FullNote) => void;
}) {
  const [showStyleBar, setShowStyleBar] = useState(false);

  const toggleLineCheck = (lineIndex: number) => {
    const lines = note.body.split("\n");
    const line = lines[lineIndex] ?? "";
    if (line.startsWith("- [ ] ")) lines[lineIndex] = line.replace("- [ ] ", "- [x] ");
    else if (line.startsWith("- [x] ")) lines[lineIndex] = line.replace("- [x] ", "- [ ] ");
    onUpdateNote(note.id, { body: lines.join("\n"), updated: "Just now" });
  };

  const openByTitle = (title: string) => {
    const found = allNotes.find((n) => n.title.toLowerCase() === title.toLowerCase());
    if (found) onOpenNote(found.id);
    else toast(`No note named “${title}” yet`);
  };

  return (
    <Page
      width={custom.editorWidth}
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
          title={note.title || "Untitled note"}
          actions={[
            {
              value: "style",
              label: showStyleBar ? "Hide style" : "Paper & font",
              short: "Style",
              icon: <SlidersHorizontalIcon />,
            },
            { value: "stick", label: "Stick to Desk", short: "Stick", icon: <PinIcon /> },
            { value: "delete", label: "Move to Trash", short: "Trash", icon: <Trash2Icon /> },
          ]}
          onAction={(a) => {
            if (a === "style") setShowStyleBar((v) => !v);
            else if (a === "stick") onStickToDesk(note);
            else onDeleteNote(note.id);
          }}
        />
      }
      toolbar={
        <EditorStyleToolbar
          note={note}
          custom={custom}
          showStyleBar={showStyleBar}
          onSpaceChange={(space) => onUpdateNote(note.id, { space, updated: "Just now" })}
          onStatusChange={(status) => onUpdateNote(note.id, { status, updated: "Just now" })}
          onCustomChange={onCustomChange}
        />
      }
    >
      <div
        data-slot="pad-editor-sheet"
        className={cn(
          "flex flex-col overflow-hidden rounded-lg border border-border border-l-4 bg-card shadow-xs",
          COVER_SPINE[note.tone],
        )}
      >
        <div className="flex flex-col gap-2 border-b border-border bg-muted/20 px-4 py-2.5">
          <Input
            aria-label="Note title"
            className="border-transparent bg-transparent px-1 font-semibold shadow-none dark:bg-transparent"
            value={note.title}
            placeholder="Untitled note"
            onValueChange={(title) => onUpdateNote(note.id, { title, updated: "Just now" })}
          />
          {(custom.editorShowTags || custom.editorShowProps) && (
            <div className="flex flex-wrap items-center gap-2 px-1 text-xs">
              <MetaBadge variant="muted">{note.space}</MetaBadge>
              {custom.editorShowTags && (
                <span className="inline-flex flex-wrap items-center gap-1">
                  <TagIcon aria-hidden="true" className="size-3 text-muted-foreground" />
                  {note.tags.map((tag) => (
                    <MetaBadge key={tag} variant="muted">
                      #{tag}
                    </MetaBadge>
                  ))}
                </span>
              )}
              {custom.editorShowProps &&
                Object.entries(note.props).map(([k, v]) => (
                  <Badge key={k} variant="outline" className="font-mono text-label">
                    {k}: {v}
                  </Badge>
                ))}
            </div>
          )}
        </div>

        <div
          className={cn(
            "grid grid-cols-1 divide-y divide-border",
            custom.editorMode === "split" && "lg:grid-cols-2 lg:divide-x lg:divide-y-0",
          )}
        >
          {(custom.editorMode === "write" || custom.editorMode === "split") && (
            <div className="p-4" style={PAPER_BG[custom.editorPaper]}>
              <Textarea
                aria-label="Note markdown body"
                rows={11}
                className={cn(
                  "min-h-60 border-0 bg-transparent p-0 leading-7 shadow-none focus-visible:ring-0",
                  FONT_CLASS[custom.editorFont],
                )}
                value={note.body}
                onValueChange={(body) => onUpdateNote(note.id, { body, updated: "Just now" })}
              />
            </div>
          )}
          {(custom.editorMode === "read" || custom.editorMode === "split") && (
            <EditorReadPane
              note={note}
              ledger={ledger}
              custom={custom}
              onToggleLineCheck={toggleLineCheck}
              onOpenByTitle={openByTitle}
              onOpenFinances={onOpenFinances}
              onAppendLog={(line) =>
                onUpdateNote(note.id, {
                  body: `Now [You] — ${line}\n${note.body}`,
                  updated: "Just now",
                })
              }
            />
          )}
        </div>
      </div>

      {custom.editorShowLinks && note.backlinks.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card px-3.5 py-2.5 text-xs">
          <span className="inline-flex items-center gap-1.5 font-medium text-muted-foreground">
            <Link2Icon aria-hidden="true" className="size-3.5" />
            Linked from:
          </span>
          {note.backlinks.map((title) => (
            <ChipButton key={title} onClick={() => openByTitle(title)}>
              {title}
            </ChipButton>
          ))}
        </div>
      )}
    </Page>
  );
}
