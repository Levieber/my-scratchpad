import {
  ArrowLeftIcon,
  ArrowRightIcon,
  BookOpenIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  FileTextIcon,
} from "lucide-react";
import { useState } from "react";

import type { CardFieldPrefs } from "@/app/ui/components/dev/prototypes/reimagined-gallery-parts";
import { Badge } from "@/shared/ui/components/content/badge";
import { CoverButton } from "@/shared/ui/components/content/clickable-card";
import { MetaBadge } from "@/shared/ui/components/content/meta-badge";
import { Row } from "@/shared/ui/components/content/row";
import { Button } from "@/shared/ui/components/controls/button";
import { PageSection } from "@/shared/ui/components/frame/page";

import type { FullNote } from "./state";
import { NoteCardItem } from "./views-layouts";

const STATUS_COLS = [
  { key: "todo", label: "To do" },
  { key: "doing", label: "Doing" },
  { key: "review", label: "Review" },
  { key: "done", label: "Done" },
] as const;

export function BoardLayoutView({
  notes,
  prefs,
  onOpen,
  onMoveStatus,
}: {
  notes: readonly FullNote[];
  prefs: CardFieldPrefs;
  onOpen: (id: string) => void;
  onMoveStatus: (id: string, status: FullNote["status"]) => void;
}) {
  return (
    <div
      data-slot="pad-full-board"
      className="grid grid-cols-1 items-start gap-3 md:grid-cols-2 xl:grid-cols-4"
    >
      {STATUS_COLS.map((col, colIdx) => {
        const items = notes.filter((n) => n.status === col.key);
        return (
          <section
            key={col.key}
            aria-label={col.label}
            className="flex min-w-0 flex-col gap-2.5 rounded-lg border border-border bg-muted/45 p-2.5"
          >
            <div className="flex items-center justify-between gap-2 px-1">
              <h2 className="truncate text-sm font-semibold">{col.label}</h2>
              <Badge variant="secondary">{items.length}</Badge>
            </div>
            <div className="flex flex-col gap-2.5">
              {items.map((n) => (
                <div key={n.id} className="flex flex-col gap-1">
                  <NoteCardItem note={n} prefs={prefs} masonry={false} onOpen={onOpen} />
                  <div className="flex justify-end gap-1 px-1">
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={colIdx === 0}
                      aria-label={`Move ${n.title} left`}
                      onClick={() => onMoveStatus(n.id, STATUS_COLS[colIdx - 1]!.key)}
                    >
                      <ArrowLeftIcon />
                      Left
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={colIdx === STATUS_COLS.length - 1}
                      aria-label={`Move ${n.title} right`}
                      onClick={() => onMoveStatus(n.id, STATUS_COLS[colIdx + 1]!.key)}
                    >
                      Right
                      <ArrowRightIcon />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

export function SectionsLayoutView({
  notes,
  onOpen,
}: {
  notes: readonly FullNote[];
  onOpen: (id: string) => void;
}) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  return (
    <div className="flex flex-col gap-4">
      {STATUS_COLS.map((col) => {
        const items = notes.filter((n) => n.status === col.key);
        const closed = Boolean(collapsed[col.key]);
        return (
          <section
            key={col.key}
            aria-label={col.label}
            className="flex flex-col gap-2 rounded-lg border border-border bg-card p-3"
          >
            <div className="flex items-center justify-between gap-2">
              <Button
                size="sm"
                variant="ghost"
                className="-ml-1.5 font-semibold"
                onClick={() => setCollapsed((prev) => ({ ...prev, [col.key]: !closed }))}
              >
                {closed ? <ChevronRightIcon /> : <ChevronDownIcon />}
                {col.label}
              </Button>
              <Badge variant="secondary">{items.length}</Badge>
            </div>
            {!closed && (
              <ul className="flex flex-col gap-1">
                {items.map((n) => (
                  <Row
                    key={n.id}
                    className="relative flex flex-wrap items-center justify-between gap-2 p-2"
                  >
                    <CoverButton onClick={() => onOpen(n.id)}>
                      <span className="line-clamp-1">{n.title}</span>
                    </CoverButton>
                    <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <MetaBadge variant="muted">{n.space}</MetaBadge>
                      {n.props.amount && <span className="font-mono">{n.props.amount}</span>}
                      <span className="tabular-nums">{n.updated}</span>
                    </div>
                  </Row>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}

export function PagesLayoutView({
  notes,
  onOpen,
}: {
  notes: readonly FullNote[];
  onOpen: (id: string) => void;
}) {
  const spaces = ["Money", "Autumn Release", "Household", "Reading & Ideas"] as const;
  const [closed, setClosed] = useState<Record<string, boolean>>({});
  return (
    <PageSection id="pages-tree" title="Pages tree (nested under Notebooks)">
      <ul className="flex flex-col gap-2">
        {spaces.map((space) => {
          const children = notes.filter((n) => n.space === space);
          const isClosed = Boolean(closed[space]);
          return (
            <li key={space} className="rounded-lg border border-border bg-card p-2.5">
              <div className="flex items-center justify-between gap-2">
                <Button
                  size="sm"
                  variant="ghost"
                  className="-ml-1 font-semibold"
                  onClick={() => setClosed((p) => ({ ...p, [space]: !isClosed }))}
                >
                  {isClosed ? <ChevronRightIcon /> : <ChevronDownIcon />}
                  <BookOpenIcon />
                  {space}
                </Button>
                <MetaBadge variant="muted">{children.length} subpages</MetaBadge>
              </div>
              {!isClosed && (
                <ul className="mt-1.5 ml-5 flex flex-col gap-1 border-l border-border pl-3">
                  {children.map((n) => (
                    <Row
                      key={n.id}
                      className="relative flex flex-wrap items-center justify-between gap-2 p-2"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <FileTextIcon
                          aria-hidden="true"
                          className="size-3.5 flex-none text-muted-foreground"
                        />
                        <CoverButton onClick={() => onOpen(n.id)}>
                          <span className="line-clamp-1">{n.title}</span>
                        </CoverButton>
                      </div>
                      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        {n.author !== "You" && (
                          <MetaBadge variant="secondary">{n.author}</MetaBadge>
                        )}
                        <span className="tabular-nums">{n.updated}</span>
                      </div>
                    </Row>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </PageSection>
  );
}
