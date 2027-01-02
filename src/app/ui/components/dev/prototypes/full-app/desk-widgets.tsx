import { BotIcon, CheckIcon, NotebookPenIcon, TrendingUpIcon } from "lucide-react";
import { useState } from "react";

import {
  BRL,
  entryInBrl,
  type LedgerEntry,
} from "@/app/ui/components/dev/prototypes/finances-data";
import { ClickableCard, CoverButton } from "@/shared/ui/components/content/clickable-card";
import { MetaBadge } from "@/shared/ui/components/content/meta-badge";
import { Row } from "@/shared/ui/components/content/row";
import { Button } from "@/shared/ui/components/controls/button";
import { Segmented, SegmentedItem } from "@/shared/ui/components/controls/choice";
import { Input } from "@/shared/ui/components/controls/text-input";
import { PageSection } from "@/shared/ui/components/frame/page";

import type { FullNote, ShellRoute } from "./state";

export function DeskRecentSection({
  notes,
  onOpenNote,
}: {
  notes: readonly FullNote[];
  onOpenNote: (id: string) => void;
}) {
  return (
    <PageSection id="desk-recent" title="Recent notes">
      <ul className="flex flex-col gap-1">
        {notes.slice(0, 5).map((n) => (
          <Row
            key={n.id}
            className="relative flex flex-wrap items-center justify-between gap-2 p-2.5"
          >
            <CoverButton onClick={() => onOpenNote(n.id)}>
              <span className="line-clamp-1">{n.title || "Untitled note"}</span>
            </CoverButton>
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <MetaBadge variant="muted">{n.space}</MetaBadge>
              {n.author !== "You" && <MetaBadge variant="secondary">{n.author}</MetaBadge>}
              <span className="tabular-nums">{n.updated}</span>
            </div>
          </Row>
        ))}
      </ul>
    </PageSection>
  );
}

export function DeskAgentBanner({
  count,
  workspaceName,
  onReview,
  onMarkReviewed,
}: {
  count: number;
  workspaceName: string;
  onReview: () => void;
  onMarkReviewed: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-3.5 py-2.5">
      <div className="flex min-w-0 items-center gap-2 text-sm">
        <BotIcon aria-hidden="true" className="size-4 flex-none text-primary" />
        <span className="min-w-0 wrap-anywhere">
          <strong>{count} unreviewed agent changes</strong>{" "}
          <span className="text-muted-foreground">in {workspaceName}</span>
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <Button size="sm" variant="outline" onClick={onReview}>
          Review changes
        </Button>
        <Button size="sm" variant="ghost" onClick={onMarkReviewed}>
          <CheckIcon />
          Mark reviewed
        </Button>
      </div>
    </div>
  );
}

export function DeskPadSection({
  onOpenPad,
  onQuickCapture,
}: {
  onOpenPad: () => void;
  onQuickCapture: (mode: "jot" | "log" | "money", text: string) => void;
}) {
  const [padMode, setPadMode] = useState<"jot" | "log" | "money">("jot");
  const [padText, setPadText] = useState("");
  const submit = () => {
    if (!padText.trim()) return;
    onQuickCapture(padMode, padText.trim());
    setPadText("");
  };
  return (
    <PageSection id="desk-jot" title="Quick jot">
      <div className="flex flex-col gap-2.5 rounded-lg border border-border bg-card p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Segmented<"jot" | "log" | "money">
            aria-label="Quick jot preset"
            value={padMode}
            onValueChange={setPadMode}
          >
            <SegmentedItem value="jot">Scratch jot</SegmentedItem>
            <SegmentedItem value="log">Daily #log</SegmentedItem>
            <SegmentedItem value="money">Money entry</SegmentedItem>
          </Segmented>
          <Button size="sm" variant="ghost" onClick={onOpenPad}>
            Open pile & presets
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            aria-label="Quick jot input"
            className="min-w-44 flex-1"
            value={padText}
            onValueChange={setPadText}
            placeholder={
              padMode === "log"
                ? "Appends timestamped line to Log: Autumn Release…"
                : padMode === "money"
                  ? "e.g. Bakery coffee beans (adds live entry to Money)…"
                  : "Jot something fast to file later…"
            }
            onKeyDown={(e) => {
              if (e.key === "Enter") submit();
            }}
          />
          <Button onClick={submit} disabled={!padText.trim()}>
            <NotebookPenIcon />
            {padMode === "log" ? "Append" : padMode === "money" ? "Record" : "Save jot"}
          </Button>
        </div>
      </div>
    </PageSection>
  );
}

export function DeskFinancesSection({
  ledger,
  onNavigate,
  onOpenNote,
}: {
  ledger: readonly LedgerEntry[];
  onNavigate: (next: ShellRoute) => void;
  onOpenNote: (id: string) => void;
}) {
  const balance = ledger.reduce((sum, e) => sum + entryInBrl(e, 5.4), 0);
  const pendingCount = ledger.filter((e) => e.status === "pending").length;
  const openMoney = () =>
    onNavigate({ page: "views", layout: "dashboard", space: "Money", title: "Money" });
  return (
    <PageSection id="desk-finances" title="Finances snapshot (Money · May 2027)">
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        <ClickableCard className="gap-1 border-l-4 border-l-success px-3.5 py-2.5">
          <span className="text-label font-semibold text-muted-foreground uppercase">Balance</span>
          <CoverButton onClick={openMoney}>
            <span className="text-lg font-bold text-success tabular-nums">
              {BRL.format(balance)}
            </span>
          </CoverButton>
          <span className="text-xs text-muted-foreground">{ledger.length} entries in May</span>
        </ClickableCard>
        <ClickableCard className="gap-1 px-3.5 py-2.5">
          <span className="text-label font-semibold text-muted-foreground uppercase">
            Dashboard note
          </span>
          <CoverButton onClick={() => onOpenNote("n-finances")}>
            <span className="text-sm font-semibold">Open May 2027 note</span>
          </CoverButton>
          <span className="text-xs text-muted-foreground">Live pad-input & pad-total</span>
        </ClickableCard>
        <ClickableCard className="gap-1 px-3.5 py-2.5">
          <span className="inline-flex items-center gap-1 text-label font-semibold text-muted-foreground uppercase">
            <TrendingUpIcon aria-hidden="true" className="size-3.5" />
            Pending review
          </span>
          <CoverButton onClick={openMoney}>
            <span className="text-lg font-bold tabular-nums">{pendingCount} pending</span>
          </CoverButton>
          <span className="text-xs text-muted-foreground">Open Money Notebook</span>
        </ClickableCard>
      </div>
    </PageSection>
  );
}
