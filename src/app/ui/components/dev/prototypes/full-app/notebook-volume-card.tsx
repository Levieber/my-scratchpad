import { BookOpenIcon } from "lucide-react";

import type { NotebookDisplayOpts } from "@/app/ui/components/dev/prototypes/reimagined-data";
import type { SampleSpace } from "@/app/ui/components/dev/prototypes/stationery-spaces-data";
import { COVER_BAND, PAPER_LABELS } from "@/app/ui/components/dev/prototypes/stationery-tokens";
import { ClickableCard, CoverButton } from "@/shared/ui/components/content/clickable-card";
import { MetaBadge } from "@/shared/ui/components/content/meta-badge";
import { cn } from "@/shared/ui/helpers/utils";

export function NotebookVolumeCard({
  space: s,
  display,
  onOpen,
}: {
  space: SampleSpace;
  display: NotebookDisplayOpts;
  onOpen: () => void;
}) {
  return (
    <ClickableCard render={<li />} className="min-w-0 flex-row items-stretch overflow-hidden p-0">
      {/* Bound book-spine strip sets Notebooks clearly apart from loose Sticky slips */}
      <div
        aria-hidden="true"
        className={cn(
          "flex w-3.5 flex-none flex-col items-center justify-between border-r py-2",
          COVER_BAND[s.cover],
        )}
      >
        <span className="h-2 w-1 rounded-full bg-current opacity-50" />
        <span className="h-2 w-1 rounded-full bg-current opacity-50" />
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5 p-3">
        <div className="flex items-start justify-between gap-1.5">
          <CoverButton onClick={onOpen}>
            <span className="line-clamp-2 text-sm">{s.title}</span>
          </CoverButton>
          {display.showPaper && (
            <MetaBadge variant="muted" className="flex-none">
              {PAPER_LABELS[s.paper]}
            </MetaBadge>
          )}
        </div>
        <p className="line-clamp-2 text-caption text-muted-foreground wrap-anywhere">
          {s.description}
        </p>
        {display.showMetric && s.metric && (
          <div className="flex items-baseline justify-between gap-2 rounded-md bg-muted/60 px-2 py-1 text-xs">
            <span className="text-muted-foreground">{s.metric.label}</span>
            <span className="font-semibold text-success tabular-nums">{s.metric.value}</span>
          </div>
        )}
        <div className="mt-auto flex flex-wrap items-center justify-between gap-1 border-t border-border pt-1.5 text-xs text-muted-foreground tabular-nums">
          <span className="inline-flex items-center gap-1">
            <BookOpenIcon aria-hidden="true" className="size-3" />
            {s.noteCount}
          </span>
          <span className="inline-flex items-center gap-1.5">
            {display.showAgent && s.agentNote && (
              <MetaBadge variant="secondary">{s.agentNote}</MetaBadge>
            )}
            {display.showChecklist && s.checklist && (
              <span>
                {s.checklist.done}/{s.checklist.total}
              </span>
            )}
            <span>{s.updated}</span>
          </span>
        </div>
      </div>
    </ClickableCard>
  );
}
