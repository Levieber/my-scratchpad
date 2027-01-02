import { BookMarkedIcon, ScissorsIcon, TrendingUpIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { ClickableCard, CoverButton } from "@/shared/ui/components/content/clickable-card";
import { MetaBadge } from "@/shared/ui/components/content/meta-badge";
import { Button } from "@/shared/ui/components/controls/button";
import { Segmented, SegmentedItem } from "@/shared/ui/components/controls/choice";
import { Input } from "@/shared/ui/components/controls/text-input";
import { PageSection } from "@/shared/ui/components/frame/page";
import { ListMessage } from "@/shared/ui/components/messages/list-message";
import { cn } from "@/shared/ui/helpers/utils";

import type { NotebookDisplayOpts } from "./reimagined-data";
import type { SampleSpace } from "./stationery-spaces-data";
import { COVER_BAND, COVER_SPINE, PAPER_LABELS } from "./stationery-tokens";

export function DeskQuickPadWidget() {
  const [preset, setPreset] = useState<"jot" | "log" | "money">("jot");
  const [text, setText] = useState("");
  const send = () => {
    if (!text.trim()) return;
    toast.success(
      preset === "log"
        ? "Appended timestamped line to Daily Log"
        : preset === "money"
          ? "Sent quick entry to Money ledger"
          : "Tore off sheet to Pile",
    );
    setText("");
  };
  return (
    <PageSection id="desk-pad" title="Quick-Access Waiter’s pad">
      <div className="flex flex-col gap-2.5 rounded-lg border border-border bg-card p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Segmented<"jot" | "log" | "money">
            aria-label="Quick capture preset"
            value={preset}
            onValueChange={setPreset}
          >
            <SegmentedItem value="jot">Scratch jot</SegmentedItem>
            <SegmentedItem value="log">Daily #log</SegmentedItem>
            <SegmentedItem value="money">Money entry</SegmentedItem>
          </Segmented>
          <span className="text-xs text-muted-foreground">Custom presets · global shortcut</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            aria-label="Quick capture input"
            className="min-w-44 flex-1"
            value={text}
            onValueChange={setText}
            placeholder={
              preset === "log"
                ? "14:30 — Confirmed quote, ready to clear…"
                : preset === "money"
                  ? "R$ 38,50 bakery #food #checking"
                  : "Jot anything and tear off — next sheet stays ready…"
            }
            onKeyDown={(e) => {
              if (e.key === "Enter") send();
            }}
          />
          <Button onClick={send} disabled={!text.trim()}>
            <ScissorsIcon />
            {preset === "log" ? "Append" : preset === "money" ? "Record" : "Tear off"}
          </Button>
        </div>
      </div>
    </PageSection>
  );
}

export function DeskFinancesWidget() {
  return (
    <PageSection id="desk-finances" title="Finances snapshot (Money · May 2027)">
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        <div className="flex flex-col gap-1 rounded-lg border border-border border-l-4 border-l-success bg-card px-3.5 py-2.5">
          <span className="text-label font-semibold text-muted-foreground uppercase">
            Left in May
          </span>
          <span className="text-lg font-bold text-success tabular-nums">R$ 3.954,10</span>
          <span className="text-xs text-muted-foreground">Checking reconciled · R$ 0,00 diff</span>
        </div>
        <div className="flex flex-col gap-1 rounded-lg border border-border bg-card px-3.5 py-2.5">
          <span className="text-label font-semibold text-muted-foreground uppercase">
            Food budget
          </span>
          <span className="text-lg font-bold tabular-nums">R$ 418,70 left</span>
          <span className="text-xs text-muted-foreground">53% of R$ 900,00 used</span>
        </div>
        <ClickableCard className="justify-between gap-1 px-3.5 py-2.5">
          <span className="inline-flex items-center gap-1.5 text-label font-semibold text-muted-foreground uppercase">
            <TrendingUpIcon aria-hidden="true" className="size-3.5" />
            Pending review
          </span>
          <CoverButton onClick={() => toast("Opens Money ledger filtered to pending")}>
            <span className="text-lg font-bold tabular-nums">2 entries</span>
          </CoverButton>
          <span className="text-xs text-muted-foreground">1 logged by codex</span>
        </ClickableCard>
      </div>
    </PageSection>
  );
}

export function DeskNotebooksWidget({
  spaces,
  opts,
}: {
  spaces: readonly SampleSpace[];
  opts: NotebookDisplayOpts;
}) {
  return (
    <PageSection id="desk-notebooks" title="Notebook shelf (Spaces)">
      {spaces.length === 0 ? (
        <ListMessage className="p-0">No notebooks in this workspace yet.</ListMessage>
      ) : (
        <ul className="grid grid-cols-1 items-stretch gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {spaces.slice(0, 4).map((s) => (
            <ClickableCard
              key={s.id}
              render={<li />}
              className={cn(
                "min-w-0 gap-2 overflow-hidden",
                opts.coverStyle === "spine" ? cn("border-l-4 p-3.5", COVER_SPINE[s.cover]) : "p-0",
              )}
            >
              {opts.coverStyle === "band" && (
                <div
                  className={cn(
                    "flex items-center justify-between gap-2 border-b px-3 py-1.5 text-xs font-medium",
                    COVER_BAND[s.cover],
                  )}
                >
                  <span className="inline-flex items-center gap-1 truncate">
                    <BookMarkedIcon aria-hidden="true" className="size-3.5 flex-none" />
                    {s.kindLabel}
                  </span>
                  {opts.showPaper && (
                    <span className="font-mono text-label uppercase">{PAPER_LABELS[s.paper]}</span>
                  )}
                </div>
              )}
              <div
                className={cn(
                  "flex flex-1 flex-col gap-1.5",
                  opts.coverStyle === "band" && "px-3 pb-3",
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <CoverButton onClick={() => toast(`Opens notebook “${s.title}”`)}>
                    <span className="line-clamp-2 text-sm">{s.title}</span>
                  </CoverButton>
                  {opts.coverStyle === "spine" && opts.showPaper && (
                    <MetaBadge variant="muted" className="flex-none">
                      {PAPER_LABELS[s.paper]}
                    </MetaBadge>
                  )}
                </div>
                <p className="line-clamp-2 text-caption text-muted-foreground wrap-anywhere">
                  {s.description}
                </p>
                {opts.showMetric && s.metric && (
                  <div className="flex items-baseline justify-between gap-2 rounded-md bg-muted/60 px-2 py-1 text-xs">
                    <span className="text-muted-foreground">{s.metric.label}</span>
                    <span className="font-semibold text-success tabular-nums">
                      {s.metric.value}
                    </span>
                  </div>
                )}
                <div className="mt-auto flex flex-wrap items-center justify-between gap-1.5 border-t border-border pt-2 text-xs text-muted-foreground tabular-nums">
                  <span>{s.noteCount} notes</span>
                  <span className="inline-flex items-center gap-1.5">
                    {opts.showAgent && s.agentNote && (
                      <MetaBadge variant="secondary">{s.agentNote}</MetaBadge>
                    )}
                    {opts.showChecklist && s.checklist && (
                      <span>
                        {s.checklist.done}/{s.checklist.total}
                      </span>
                    )}
                    <span>{s.updated}</span>
                  </span>
                </div>
              </div>
            </ClickableCard>
          ))}
        </ul>
      )}
    </PageSection>
  );
}
