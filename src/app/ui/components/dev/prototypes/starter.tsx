import { PlusIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { ChipToggle } from "@/shared/ui/components/content/chip";
import { ClickableCard, CoverButton } from "@/shared/ui/components/content/clickable-card";
import { MetaBadge } from "@/shared/ui/components/content/meta-badge";
import { Row } from "@/shared/ui/components/content/row";
import { MultiChoice, Segmented, SegmentedItem } from "@/shared/ui/components/controls/choice";
import { Page, PageHeader, PageSection, PageToolbar } from "@/shared/ui/components/frame/page";
import { RailToggle } from "@/shared/ui/components/frame/workspace-rail";
import { ListMessage } from "@/shared/ui/components/messages/list-message";

type Status = "all" | "active" | "done";

type SampleItem = {
  id: string;
  title: string;
  summary: string;
  status: Exclude<Status, "all">;
  tags: string[];
  author?: string;
  updated: string;
};

const ITEMS: SampleItem[] = [
  {
    id: "p1",
    title: "Warm Notebook tokens",
    summary: "Audit contrast ratios across light and dark surfaces before shipping new pickers.",
    status: "active",
    tags: ["design", "a11y"],
    author: "claude-code",
    updated: "12m ago",
  },
  {
    id: "p2",
    title: "Release checklist",
    summary: "Verify database backup, changelog summary, and mobile smoke tests.",
    status: "active",
    tags: ["ops"],
    updated: "2h ago",
  },
  {
    id: "p3",
    title: "Calendar keyboard navigation",
    summary: "Arrow keys step through UTC days and Enter closes the popover onto the trigger.",
    status: "done",
    tags: ["design", "a11y"],
    author: "codex",
    updated: "Yesterday",
  },
];

const TAGS = ["design", "a11y", "ops"] as const;

export type PrototypeProps = {
  /** True when rendered without the workbench rail (e.g. `?bare=1` for clean screenshots). */
  bare?: boolean;
  /** Which of the entry's `states` to show; the first when nothing was chosen. */
  state?: string | undefined;
};

/**
 * Sample starter prototype: copy and adapt this file to build a live issue prototype with real
 * `shared/ui/components/` primitives, Warm Notebook tokens, and made-up data.
 */
export function StarterPrototype({ bare = false, state = "full" }: PrototypeProps) {
  const [status, setStatus] = useState<Status>("all");
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [current, setCurrent] = useState("p1");

  const items = state === "empty" ? [] : ITEMS;
  const visible = items.filter(
    (item) =>
      (status === "all" || item.status === status) &&
      selectedTags.every((tag) => item.tags.includes(tag)),
  );

  return (
    <Page
      width="wide"
      header={
        <PageHeader
          leading={bare ? undefined : <RailToggle />}
          title="Project brief"
          actions={[
            { value: "export", label: "Export brief" },
            { value: "new", label: "New item", short: "New", icon: <PlusIcon />, primary: true },
          ]}
          onAction={(action) => toast(`Sample action: ${action}`)}
        />
      }
      toolbar={
        <PageToolbar aria-label="Sample filters">
          <div className="flex flex-wrap items-center gap-2">
            <Segmented<Status> aria-label="Status" value={status} onValueChange={setStatus}>
              <SegmentedItem value="all">All</SegmentedItem>
              <SegmentedItem value="active">Active</SegmentedItem>
              <SegmentedItem value="done">Done</SegmentedItem>
            </Segmented>
            <MultiChoice
              aria-label="Tags"
              value={selectedTags}
              onValueChange={setSelectedTags}
              spacing={1.5}
              className="flex-wrap"
            >
              {TAGS.map((tag) => (
                <ChipToggle key={tag} value={tag}>
                  #{tag}
                </ChipToggle>
              ))}
            </MultiChoice>
          </div>
        </PageToolbar>
      }
    >
      <PageSection
        id="highlights"
        title="Highlights"
        description="Sample cards showing Warm Notebook layout, equal heights, and bottom-anchored metadata."
      >
        {visible.length === 0 ? (
          <ListMessage>{items.length === 0 ? "Nothing here yet." : "No matches."}</ListMessage>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {visible.map((item) => (
              <ClickableCard key={item.id} current={current === item.id} className="gap-2 p-3">
                <CoverButton onClick={() => setCurrent(item.id)}>{item.title}</CoverButton>
                <p className="text-caption text-muted-foreground">{item.summary}</p>
                <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-2">
                  {item.tags.map((tag) => (
                    <MetaBadge key={tag} variant="muted">
                      #{tag}
                    </MetaBadge>
                  ))}
                </div>
                <div className="flex items-center justify-between border-t border-border pt-2 text-xs text-muted-foreground">
                  {item.author ? (
                    <MetaBadge variant="secondary">{item.author}</MetaBadge>
                  ) : (
                    <span>You</span>
                  )}
                  <span className="tabular-nums">{item.updated}</span>
                </div>
              </ClickableCard>
            ))}
          </div>
        )}
      </PageSection>

      <PageSection id="activity" title="Recent notes">
        <div className="flex flex-col gap-1">
          {items.length === 0 && <ListMessage>No notes yet.</ListMessage>}
          {items.map((item) => (
            <Row
              key={item.id}
              current={current === item.id}
              className="relative flex items-center justify-between gap-2 p-2.5"
            >
              <CoverButton onClick={() => setCurrent(item.id)}>{item.title}</CoverButton>
              <span className="flex-none text-xs text-muted-foreground tabular-nums">
                {item.updated}
              </span>
            </Row>
          ))}
        </div>
      </PageSection>
    </Page>
  );
}
