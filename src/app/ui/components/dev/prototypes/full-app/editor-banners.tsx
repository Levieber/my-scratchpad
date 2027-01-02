import { CheckIcon, ChevronRightIcon, Link2Icon, TagIcon } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/shared/ui/components/content/badge";
import { ChipButton } from "@/shared/ui/components/content/chip";
import { MetaBadge } from "@/shared/ui/components/content/meta-badge";
import { Button } from "@/shared/ui/components/controls/button";
import { Select } from "@/shared/ui/components/controls/select";

import type { FullNote } from "./state";

export function EditorMetaStrip({ note }: { note: FullNote }) {
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-1.5 text-xs">
      <TagIcon aria-hidden="true" className="size-3.5 text-muted-foreground" />
      {note.tags.length === 0 ? (
        <span className="text-muted-foreground">No tags</span>
      ) : (
        note.tags.map((tag) => (
          <MetaBadge key={tag} variant="muted">
            #{tag}
          </MetaBadge>
        ))
      )}
      {Object.entries(note.props).map(([k, v]) => (
        <Badge key={k} variant="outline" className="font-mono text-label">
          {k}: {v}
        </Badge>
      ))}
    </div>
  );
}

const NOTEBOOKS: FullNote["space"][] = ["Autumn Release", "Money", "Reading & Ideas", "Household"];

export function EditorBreadcrumbs({
  note,
  parent,
  isShared,
  onOpenNotebook,
  onOpenNote,
}: {
  note: FullNote;
  parent: FullNote | null;
  isShared: boolean;
  onOpenNotebook: (space: FullNote["space"]) => void;
  onOpenNote: (id: string, keep?: boolean) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
      <button
        type="button"
        className="rounded-sm px-1 py-0.5 hover:bg-muted hover:text-foreground"
        onClick={() => onOpenNotebook(note.space)}
      >
        {note.space}
      </button>
      {parent && (
        <>
          <ChevronRightIcon aria-hidden="true" className="size-3" />
          <button
            type="button"
            className="rounded-sm px-1 py-0.5 hover:bg-muted hover:text-foreground"
            onClick={() => onOpenNote(parent.id, false)}
          >
            {parent.title}
          </button>
        </>
      )}
      {isShared && (
        <Badge variant="secondary" className="ml-auto">
          Shared link active
        </Badge>
      )}
    </div>
  );
}

export function EditorTempBanner({
  saveSpace,
  onSaveSpaceChange,
  onSave,
  onDiscard,
}: {
  saveSpace: FullNote["space"];
  onSaveSpaceChange: (space: FullNote["space"]) => void;
  onSave: () => void;
  onDiscard: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed border-primary/50 bg-card px-3.5 py-2.5 text-xs">
      <span className="text-foreground">
        <strong>Temporary note</strong> — stays only in this tab until you save or discard it.
      </span>
      <div className="flex flex-wrap items-center gap-2">
        <Select
          label="Save to notebook"
          value={saveSpace}
          options={NOTEBOOKS.map((s) => ({ value: s, label: s }))}
          onValueChange={(v) => onSaveSpaceChange(v as FullNote["space"])}
        />
        <Button size="sm" onClick={onSave}>
          <CheckIcon />
          Save to {saveSpace}
        </Button>
        <Button size="sm" variant="ghost" onClick={onDiscard}>
          Discard
        </Button>
      </div>
    </div>
  );
}

export function EditorHistoryPanel({ note, onClose }: { note: FullNote; onClose: () => void }) {
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-border bg-card p-3.5 text-xs">
      <div className="flex items-center justify-between">
        <span className="font-semibold">Recent revisions</span>
        <Button size="sm" variant="ghost" onClick={onClose}>
          Close
        </Button>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-muted/50 px-2.5 py-2">
        <span>
          Current · edited by {note.author} ({note.updated})
        </span>
        <Badge variant="outline">Active</Badge>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border px-2.5 py-2">
        <span>Yesterday 18:10 · edited by You</span>
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            toast.success("Restored previous revision");
            onClose();
          }}
        >
          Restore
        </Button>
      </div>
    </div>
  );
}

export function EditorLinksFooter({
  subpages,
  backlinks,
  onOpenNote,
  onOpenByTitle,
}: {
  subpages: readonly FullNote[];
  backlinks: readonly string[];
  onOpenNote: (id: string, keep?: boolean) => void;
  onOpenByTitle: (title: string) => void;
}) {
  if (subpages.length === 0 && backlinks.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 border-t border-border bg-muted/20 px-4 py-2 text-xs text-muted-foreground">
      {subpages.length > 0 && (
        <>
          <span className="font-medium">Subpages:</span>
          {subpages.map((sp) => (
            <ChipButton key={sp.id} onClick={() => onOpenNote(sp.id, false)}>
              {sp.title}
            </ChipButton>
          ))}
        </>
      )}
      {backlinks.length > 0 && (
        <>
          <span className="inline-flex items-center gap-1 font-medium">
            <Link2Icon aria-hidden="true" className="size-3.5" />
            Linked from:
          </span>
          {backlinks.map((link) => (
            <ChipButton key={link} onClick={() => onOpenByTitle(link)}>
              {link}
            </ChipButton>
          ))}
        </>
      )}
    </div>
  );
}
