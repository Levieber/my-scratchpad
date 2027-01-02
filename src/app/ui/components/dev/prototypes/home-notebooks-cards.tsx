import { BookMarkedIcon, BookOpenIcon, PlusIcon, SparklesIcon } from "lucide-react";
import { toast } from "sonner";

import { ClickableCard, CoverButton } from "@/shared/ui/components/content/clickable-card";
import { MetaBadge } from "@/shared/ui/components/content/meta-badge";
import { Button } from "@/shared/ui/components/controls/button";
import { Select } from "@/shared/ui/components/controls/select";
import { cn } from "@/shared/ui/helpers/utils";

import type { SampleSpace } from "./stationery-spaces-data";
import {
  COVER_BAND,
  COVER_LABELS,
  COVER_SPINE,
  type CoverTone,
  PAPER_LABELS,
  type PaperStyle,
} from "./stationery-tokens";

export function EmptyNotebooks({ workspaceName }: { workspaceName: string }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-border bg-card p-6 text-center">
      <BookOpenIcon aria-hidden="true" className="size-6 text-muted-foreground" />
      <p className="text-sm font-semibold">No notebooks in {workspaceName} yet</p>
      <Button variant="outline" size="sm" onClick={() => toast("Creates a new Space")}>
        <PlusIcon />
        New notebook
      </Button>
    </div>
  );
}

export function NotebookCardA({
  space,
  cover,
  paper,
}: {
  space: SampleSpace;
  cover: CoverTone;
  paper: PaperStyle;
}) {
  return (
    <ClickableCard
      render={<li />}
      className={cn("min-w-0 gap-2 border-l-4 p-3.5 max-wide:p-3", COVER_SPINE[cover])}
    >
      <div className="flex items-start justify-between gap-2">
        <CoverButton onClick={() => toast(`Opens notebook “${space.title}”`)}>
          <span className="line-clamp-2 text-sm">{space.title}</span>
        </CoverButton>
        <MetaBadge variant="muted" className="flex-none">
          {PAPER_LABELS[paper]}
        </MetaBadge>
      </div>
      <p className="line-clamp-2 text-caption text-muted-foreground wrap-anywhere">
        {space.description}
      </p>
      {space.metric && (
        <div className="flex items-baseline justify-between gap-2 rounded-md bg-muted/60 px-2 py-1 text-xs">
          <span className="text-muted-foreground">{space.metric.label}</span>
          <span
            className={cn(
              "font-semibold tabular-nums",
              space.metric.tone === "success" && "text-success",
            )}
          >
            {space.metric.value}
          </span>
        </div>
      )}
      <div className="mt-auto flex flex-wrap items-center justify-between gap-x-2 gap-y-1 border-t border-border pt-2 text-xs text-muted-foreground tabular-nums">
        <span>{space.noteCount} notes</span>
        <span className="inline-flex items-center gap-2">
          {space.agentNote && <MetaBadge variant="secondary">{space.agentNote}</MetaBadge>}
          {space.checklist && (
            <span>
              {space.checklist.done}/{space.checklist.total}
            </span>
          )}
          <span>{space.updated}</span>
        </span>
      </div>
    </ClickableCard>
  );
}

export function NotebookCardB({
  space,
  cover,
  paper,
  editing,
  onToggleEdit,
  onStyleChange,
}: {
  space: SampleSpace;
  cover: CoverTone;
  paper: PaperStyle;
  editing: boolean;
  onToggleEdit: () => void;
  onStyleChange: (next: { cover: CoverTone; paper: PaperStyle }) => void;
}) {
  return (
    <ClickableCard render={<li />} className="min-w-0 gap-2.5 overflow-hidden p-0">
      <div
        className={cn(
          "flex items-center justify-between gap-2 border-b px-3.5 py-2 text-xs font-medium",
          COVER_BAND[cover],
        )}
      >
        <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
          <BookMarkedIcon aria-hidden="true" className="size-3.5 flex-none" />
          <span className="truncate">{space.kindLabel}</span>
        </span>
        <span className="flex-none font-mono text-label uppercase">{PAPER_LABELS[paper]}</span>
      </div>
      <div className="flex flex-1 flex-col gap-2 px-3.5 pb-3.5">
        <div className="flex items-start justify-between gap-2">
          <CoverButton onClick={() => toast(`Opens notebook “${space.title}”`)}>
            <span className="line-clamp-2 text-base font-semibold">{space.title}</span>
          </CoverButton>
          <Button
            size="sm"
            variant="ghost"
            className="relative z-10 flex-none"
            onClick={onToggleEdit}
          >
            <SparklesIcon />
            Style
          </Button>
        </div>
        <p className="line-clamp-2 text-caption text-muted-foreground wrap-anywhere">
          {space.description}
        </p>
        {space.metric && (
          <div className="flex items-baseline justify-between gap-2 rounded-md border border-border bg-background px-2.5 py-1.5 text-xs">
            <span className="text-muted-foreground">{space.metric.label}</span>
            <span className="font-semibold text-success tabular-nums">{space.metric.value}</span>
          </div>
        )}
        {editing && (
          <div className="relative z-10 flex flex-wrap items-center gap-2 rounded-md border border-border bg-muted/50 p-2">
            <Select
              label="Cover"
              value={cover}
              options={(Object.keys(COVER_LABELS) as CoverTone[]).map((k) => ({
                value: k,
                label: COVER_LABELS[k],
              }))}
              onValueChange={(next) => onStyleChange({ cover: next as CoverTone, paper })}
            />
            <Select
              label="Paper"
              value={paper}
              options={(Object.keys(PAPER_LABELS) as PaperStyle[]).map((k) => ({
                value: k,
                label: PAPER_LABELS[k],
              }))}
              onValueChange={(next) => onStyleChange({ cover, paper: next as PaperStyle })}
            />
          </div>
        )}
        <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-dashed border-border pt-2 text-xs text-muted-foreground tabular-nums">
          <span>{space.noteCount} sheets</span>
          <span className="inline-flex items-center gap-2">
            {space.agentNote && <MetaBadge variant="secondary">{space.agentNote}</MetaBadge>}
            {space.checklist && (
              <span>
                {space.checklist.done}/{space.checklist.total} done
              </span>
            )}
            <span>{space.updated}</span>
          </span>
        </div>
      </div>
    </ClickableCard>
  );
}
