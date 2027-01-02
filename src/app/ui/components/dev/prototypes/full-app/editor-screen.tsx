import {
  ArrowLeftIcon,
  Link2Icon,
  PinIcon,
  SendIcon,
  SlidersHorizontalIcon,
  TagIcon,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { COVER_SPINE } from "@/app/ui/components/dev/prototypes/stationery-tokens";
import { Badge } from "@/shared/ui/components/content/badge";
import { MetaBadge } from "@/shared/ui/components/content/meta-badge";
import { Button } from "@/shared/ui/components/controls/button";
import { Input, Textarea } from "@/shared/ui/components/controls/text-input";
import { Page, PageHeader } from "@/shared/ui/components/frame/page";
import { RailToggle } from "@/shared/ui/components/frame/workspace-rail";
import { cn } from "@/shared/ui/helpers/utils";

import { EditorStyleToolbar, FONT_CLASS, PAPER_BG } from "./editor-toolbar";
import type { AppCustomization, FullNote } from "./state";

export function EditorScreen({
  note,
  allNotes,
  custom,
  onCustomChange,
  onBack,
  onOpenNote,
  onUpdateBody,
  onStickToDesk,
}: {
  note: FullNote;
  allNotes: readonly FullNote[];
  custom: AppCustomization;
  onCustomChange: (patch: Partial<AppCustomization>) => void;
  onBack: () => void;
  onOpenNote: (id: string) => void;
  onUpdateBody: (id: string, body: string) => void;
  onStickToDesk: (note: FullNote) => void;
}) {
  const [logAppend, setLogAppend] = useState("");
  const [showStyleBar, setShowStyleBar] = useState(true);

  const appendLine = () => {
    if (!logAppend.trim()) return;
    onUpdateBody(note.id, `Now [You] — ${logAppend.trim()}\n${note.body}`);
    setLogAppend("");
    toast.success("Appended timestamped line to note");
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
          title={note.title}
          actions={[
            {
              value: "style",
              label: showStyleBar ? "Hide editor style" : "Editor style",
              short: "Style",
              icon: <SlidersHorizontalIcon />,
            },
            { value: "stick", label: "Stick to Desk", short: "Stick", icon: <PinIcon /> },
          ]}
          onAction={(a) => (a === "style" ? setShowStyleBar((v) => !v) : onStickToDesk(note))}
        />
      }
      toolbar={
        <EditorStyleToolbar
          note={note}
          allNotes={allNotes}
          custom={custom}
          showStyleBar={showStyleBar}
          onOpenNote={onOpenNote}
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
        {(custom.editorShowTags || custom.editorShowProps) && (
          <div className="flex flex-wrap items-center gap-2 border-b border-border bg-muted/25 px-4 py-2 text-xs">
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
                rows={10}
                className={cn(
                  "min-h-56 border-0 bg-transparent p-0 leading-7 shadow-none focus-visible:ring-0",
                  FONT_CLASS[custom.editorFont],
                )}
                value={note.body}
                onValueChange={(next) => onUpdateBody(note.id, next)}
              />
            </div>
          )}

          {(custom.editorMode === "read" || custom.editorMode === "split") && (
            <div
              className={cn("flex flex-col gap-3 p-4", FONT_CLASS[custom.editorFont])}
              style={PAPER_BG[custom.editorPaper]}
            >
              <div className="text-sm leading-7 whitespace-pre-wrap wrap-anywhere">{note.body}</div>

              {note.kind === "dashboard" && (
                <div className="grid grid-cols-1 gap-2 rounded-md border border-border bg-background p-3 sm:grid-cols-3">
                  <div>
                    <p className="text-label text-muted-foreground uppercase">Balance</p>
                    <p className="font-mono text-base font-bold text-success tabular-nums">
                      R$ 3.954,10
                    </p>
                  </div>
                  <div>
                    <p className="text-label text-muted-foreground uppercase">USD → BRL</p>
                    <p className="font-mono text-base font-semibold tabular-nums">5.40</p>
                  </div>
                  <div>
                    <p className="text-label text-muted-foreground uppercase">Reconcile</p>
                    <p className="font-mono text-base font-semibold text-success tabular-nums">
                      R$ 0.00
                    </p>
                  </div>
                </div>
              )}

              {note.kind === "log" && (
                <div className="flex flex-wrap items-center gap-2 border-t border-border pt-2.5">
                  <Input
                    aria-label="Append log line"
                    className="min-w-44 flex-1 bg-card"
                    value={logAppend}
                    onValueChange={setLogAppend}
                    placeholder="Append timestamped line to this log…"
                    onKeyDown={(e) => {
                      if (e.key === "Enter") appendLine();
                    }}
                  />
                  <Button size="sm" onClick={appendLine} disabled={!logAppend.trim()}>
                    <SendIcon />
                    Append
                  </Button>
                </div>
              )}
            </div>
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
            <MetaBadge key={title} variant="muted">
              {title}
            </MetaBadge>
          ))}
        </div>
      )}
    </Page>
  );
}
