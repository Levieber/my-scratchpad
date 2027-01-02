import { ArrowDownIcon, ArrowLeftIcon, ArrowRightIcon, ArrowUpIcon } from "lucide-react";

import { Badge } from "@/shared/ui/components/content/badge";
import { ClickableCard, CoverButton } from "@/shared/ui/components/content/clickable-card";
import { MetaBadge } from "@/shared/ui/components/content/meta-badge";
import { Button } from "@/shared/ui/components/controls/button";
import { cn } from "@/shared/ui/helpers/utils";

import { COVER_SPINE, type CoverTone } from "./stationery-tokens";

export type StatusKey = "todo" | "doing" | "review" | "done";

export type IndexCard = {
  id: string;
  title: string;
  summary: string;
  status: StatusKey;
  space: "Autumn Release" | "Money" | "Reading & Ideas";
  tone: CoverTone;
  tags: string[];
  author: "You" | "claude-code" | "codex";
  metric?: string;
  checklist?: string;
};

export const INITIAL_CARDS: IndexCard[] = [
  {
    id: "ic-1",
    title: "Mobile 320 px layout sweep across tables and dialogs",
    summary: "Check no horizontal overflow on Finances table and Share confirmation step.",
    status: "doing",
    space: "Autumn Release",
    tone: "terracotta",
    tags: ["a11y", "pwa"],
    author: "claude-code",
    checklist: "4/6",
  },
  {
    id: "ic-2",
    title: "Reconcile May checking statement against bank CSV",
    summary: "Three pending entries left before marking the month closed.",
    status: "doing",
    space: "Money",
    tone: "sage",
    tags: ["finance", "may"],
    author: "You",
    metric: "Diff R$ -42,50",
  },
  {
    id: "ic-3",
    title: "Draft Postgres schema for pins, stickies, and card order",
    summary: "Depends on #590 approval: keep pin tint optional and card position fractional.",
    status: "todo",
    space: "Autumn Release",
    tone: "terracotta",
    tags: ["schema", "postgres"],
    author: "You",
    checklist: "1/5",
  },
  {
    id: "ic-4",
    title: "Compare annual vs quarterly budget views for IRPF summary",
    summary: "Test year(date) grouping on 400+ synthetic records.",
    status: "todo",
    space: "Money",
    tone: "sage",
    tags: ["finance", "idea"],
    author: "codex",
  },
  {
    id: "ic-5",
    title: "Notes from Pattern Language chapter on quiet alcoves",
    summary: "A calm desk balances quick jots at hand with deep reference shelved out of sight.",
    status: "review",
    space: "Reading & Ideas",
    tone: "amber",
    tags: ["design", "quote"],
    author: "You",
  },
  {
    id: "ic-6",
    title: "Verify offline outbox keeps edits during server restart",
    summary: "Tested rapid typing + reload during rehearsed deploy window.",
    status: "done",
    space: "Autumn Release",
    tone: "terracotta",
    tags: ["offline", "tested"],
    author: "claude-code",
    checklist: "3/3",
  },
];

export const STATUS_COLUMNS: { key: StatusKey; label: string; wip?: number }[] = [
  { key: "todo", label: "To do" },
  { key: "doing", label: "Doing", wip: 2 },
  { key: "review", label: "Review" },
  { key: "done", label: "Done" },
];

export const CARD_SPACES = ["Autumn Release", "Money", "Reading & Ideas"] as const;

export function CardTile({
  card,
  selected,
  onSelect,
  canMovePrev,
  canMoveNext,
  onMovePrev,
  onMoveNext,
  reorderMode = false,
}: {
  card: IndexCard;
  selected: boolean;
  onSelect: () => void;
  canMovePrev: boolean;
  canMoveNext: boolean;
  onMovePrev: () => void;
  onMoveNext: () => void;
  reorderMode?: boolean;
}) {
  return (
    <ClickableCard
      render={<li />}
      current={selected}
      className={cn("min-w-0 gap-2 border-l-4 p-0", COVER_SPINE[card.tone])}
    >
      <div className="flex items-center justify-between gap-2 border-b border-primary/25 bg-muted/35 px-3 py-1.5 text-xs">
        <span className="min-w-0 truncate font-medium text-muted-foreground">{card.space}</span>
        <span className="flex-none font-mono text-label text-muted-foreground uppercase">
          {card.status}
        </span>
      </div>
      <div className="flex flex-1 flex-col gap-1.5 px-3 pb-3">
        <CoverButton onClick={onSelect}>
          <span className="line-clamp-2 text-sm">{card.title}</span>
        </CoverButton>
        <p className="line-clamp-2 text-caption text-muted-foreground wrap-anywhere">
          {card.summary}
        </p>
        <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-1.5">
          {card.metric && <Badge variant="outline">{card.metric}</Badge>}
          {card.checklist && <MetaBadge variant="muted">{card.checklist} tasks</MetaBadge>}
          {card.author !== "You" && <MetaBadge variant="secondary">{card.author}</MetaBadge>}
          {card.tags.slice(0, 2).map((tag) => (
            <MetaBadge key={tag} variant="muted">
              #{tag}
            </MetaBadge>
          ))}
        </div>
        <div className="relative z-10 flex items-center justify-end gap-1 border-t border-border pt-2">
          <Button
            size="sm"
            variant="ghost"
            disabled={!canMovePrev}
            aria-label={reorderMode ? `Move ${card.title} earlier` : `Move ${card.title} left`}
            onClick={onMovePrev}
          >
            {reorderMode ? <ArrowUpIcon /> : <ArrowLeftIcon />}
            {reorderMode ? "Earlier" : "Left"}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={!canMoveNext}
            aria-label={reorderMode ? `Move ${card.title} later` : `Move ${card.title} right`}
            onClick={onMoveNext}
          >
            {reorderMode ? "Later" : "Right"}
            {reorderMode ? <ArrowDownIcon /> : <ArrowRightIcon />}
          </Button>
        </div>
      </div>
    </ClickableCard>
  );
}
