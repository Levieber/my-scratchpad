import { CheckIcon, RotateCcwIcon, Trash2Icon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import type { ActivityItem } from "@/app/ui/components/dev/prototypes/activity-data";
import { ActivityCard } from "@/app/ui/components/dev/prototypes/activity-parts";
import { MetaBadge } from "@/shared/ui/components/content/meta-badge";
import { Row } from "@/shared/ui/components/content/row";
import { Button } from "@/shared/ui/components/controls/button";
import { Segmented, SegmentedItem } from "@/shared/ui/components/controls/choice";
import { Page, PageHeader, PageToolbar } from "@/shared/ui/components/frame/page";
import { RailToggle } from "@/shared/ui/components/frame/workspace-rail";
import { ListMessage } from "@/shared/ui/components/messages/list-message";

import type { TrashEntry } from "./state";

export function LiveActivityScreen({
  items,
  initialActor = "everyone",
  onReview,
  onReviewAll,
  onUndo,
}: {
  items: readonly ActivityItem[];
  initialActor?: "everyone" | "agents" | undefined;
  onReview: (id: string) => void;
  onReviewAll: () => void;
  onUndo: (id: string) => void;
}) {
  const [actor, setActor] = useState<"everyone" | "agents" | "human" | "schedule">(initialActor);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({ "act-1": true });
  const unreviewed = items.filter((i) => i.actorKind === "agent" && !i.reviewed).length;
  const visible = items.filter((i) =>
    actor === "everyone"
      ? true
      : actor === "agents"
        ? i.actorKind === "agent"
        : actor === "human"
          ? i.actorKind === "human"
          : i.actorKind === "schedule",
  );
  return (
    <Page
      width="wide"
      header={
        <PageHeader
          leading={<RailToggle />}
          title="Activity logbook"
          actions={
            unreviewed > 0
              ? [
                  {
                    value: "all",
                    label: `Mark ${unreviewed} reviewed`,
                    short: "Review all",
                    icon: <CheckIcon />,
                  },
                ]
              : []
          }
          onAction={onReviewAll}
        />
      }
      toolbar={
        <PageToolbar aria-label="Activity actor filter">
          <Segmented<"everyone" | "agents" | "human" | "schedule">
            aria-label="Filter actor"
            value={actor}
            onValueChange={setActor}
          >
            <SegmentedItem value="everyone">Everyone</SegmentedItem>
            <SegmentedItem value="agents">Agents</SegmentedItem>
            <SegmentedItem value="human">You</SegmentedItem>
            <SegmentedItem value="schedule">Schedule</SegmentedItem>
          </Segmented>
        </PageToolbar>
      }
    >
      {visible.length === 0 ? (
        <ListMessage className="p-0">No activity entries in this filter.</ListMessage>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {visible.map((item) => (
            <ActivityCard
              key={item.id}
              item={item}
              open={Boolean(expanded[item.id])}
              onToggle={() => setExpanded((p) => ({ ...p, [item.id]: !p[item.id] }))}
              onReview={() => onReview(item.id)}
              onUndo={() => onUndo(item.id)}
            />
          ))}
        </ul>
      )}
    </Page>
  );
}

export function LiveTrashScreen({
  items,
  onRestore,
  onEmpty,
}: {
  items: readonly TrashEntry[];
  onRestore: (id: string) => void;
  onEmpty: () => void;
}) {
  return (
    <Page
      width="list"
      header={
        <PageHeader
          leading={<RailToggle />}
          title="Trash"
          actions={
            items.length > 0
              ? [{ value: "empty", label: "Empty trash", short: "Empty", icon: <Trash2Icon /> }]
              : []
          }
          onAction={() => {
            onEmpty();
            toast("Emptied trash");
          }}
        />
      }
    >
      {items.length === 0 ? (
        <ListMessage className="p-0">Trash is empty.</ListMessage>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {items.map((item) => (
            <Row key={item.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="truncate font-medium">{item.title}</span>
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <MetaBadge variant="muted">{item.kind}</MetaBadge>
                  {item.space && <MetaBadge variant="muted">{item.space}</MetaBadge>}
                  <span>Deleted {item.deletedAt}</span>
                </div>
              </div>
              <Button size="sm" variant="outline" onClick={() => onRestore(item.id)}>
                <RotateCcwIcon />
                Restore
              </Button>
            </Row>
          ))}
        </ul>
      )}
    </Page>
  );
}
