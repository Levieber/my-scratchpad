import { AlertTriangleIcon, CheckIcon, SendIcon } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/shared/ui/components/controls/button";
import { Segmented, SegmentedItem } from "@/shared/ui/components/controls/choice";
import { FormField } from "@/shared/ui/components/controls/form-field";
import { Select } from "@/shared/ui/components/controls/select";
import { Input } from "@/shared/ui/components/controls/text-input";
import { Page, PageHeader, PageSection, PageToolbar } from "@/shared/ui/components/frame/page";
import { RailToggle } from "@/shared/ui/components/frame/workspace-rail";
import { AlertCard } from "@/shared/ui/components/messages/alert-card";
import { ListMessage } from "@/shared/ui/components/messages/list-message";

import {
  type ActivityItem,
  INITIAL_ACTIVITY,
  INITIAL_LOGS,
  type ProjectLogNote,
} from "./activity-data";
import { ActivityCard, ProjectLogsSection } from "./activity-parts";
import type { PrototypeProps } from "./starter";

type ActorFilter = "everyone" | "agents" | "human" | "schedule";
type LogTab = "stream" | "logs";

export function ActivityLogbookPrototype({ bare = false, state = "mixed" }: PrototypeProps) {
  const isEmpty = state === "empty";
  const seq = useRef(1);
  const [actor, setActor] = useState<ActorFilter>(state === "agents-only" ? "agents" : "everyone");
  const [tab, setTab] = useState<LogTab>("stream");
  const [items, setItems] = useState<ActivityItem[]>(isEmpty ? [] : INITIAL_ACTIVITY);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({ "act-1": true });
  const [needsHand, setNeedsHand] = useState<string | null>(null);
  const [logs, setLogs] = useState<ProjectLogNote[]>(isEmpty ? [] : INITIAL_LOGS);
  const [targetLogId, setTargetLogId] = useState(INITIAL_LOGS[0]!.id);
  const [logLine, setLogLine] = useState("");

  const unreviewedCount = items.filter((i) => i.actorKind === "agent" && !i.reviewed).length;
  const visible = items.filter((i) =>
    actor === "everyone"
      ? true
      : actor === "agents"
        ? i.actorKind === "agent"
        : actor === "human"
          ? i.actorKind === "human"
          : i.actorKind === "schedule",
  );

  const undoSession = (item: ActivityItem) => {
    if (item.id === "act-1") {
      setNeedsHand(
        "“Autumn Release — Go/No-Go checklist” was edited again after claude-code’s change. The other note was undone; review this one by hand.",
      );
      setItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, reviewed: true } : i)));
      return;
    }
    setItems((prev) =>
      prev.map((i) => (i.id === item.id ? { ...i, reviewed: true, reverted: true } : i)),
    );
    toast.success(`Undid ${item.actorLabel}’s change`);
  };

  const appendHumanLog = () => {
    const text = logLine.trim();
    if (!text) return;
    const target = logs.find((l) => l.id === targetLogId) ?? logs[0];
    if (!target) return;
    setLogs((prev) =>
      prev.map((l) =>
        l.id === target.id ? { ...l, lines: [{ time: "Now", actor: "You", text }, ...l.lines] } : l,
      ),
    );
    setItems((prev) => [
      {
        id: `act-${seq.current++}`,
        actorKind: "human",
        actorLabel: "You",
        client: "pwa",
        when: "Just now",
        space: target.space,
        summary: `Appended a line to “${target.title}”`,
        reviewed: true,
        changes: [
          { target: target.title, action: "appended", added: [`Now — ${text}`], removed: [] },
        ],
      },
      ...prev,
    ]);
    setLogLine("");
    toast.success(`Appended to “${target.title}”`);
  };

  return (
    <Page
      width="wide"
      header={
        <PageHeader
          leading={bare ? undefined : <RailToggle />}
          title="Activity logbook"
          actions={
            unreviewedCount > 0
              ? [
                  {
                    value: "review-all",
                    label: `Mark ${unreviewedCount} reviewed`,
                    short: "Review all",
                    icon: <CheckIcon />,
                  },
                ]
              : []
          }
          onAction={() => {
            setItems((prev) => prev.map((i) => ({ ...i, reviewed: true })));
            toast.success("All agent sessions marked reviewed");
          }}
        />
      }
      toolbar={
        <PageToolbar aria-label="Activity filters">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Segmented<LogTab> aria-label="Logbook view" value={tab} onValueChange={setTab}>
              <SegmentedItem value="stream">
                Activity stream {unreviewedCount > 0 ? `(${unreviewedCount} to review)` : ""}
              </SegmentedItem>
              <SegmentedItem value="logs">Project #log notes</SegmentedItem>
            </Segmented>
            {tab === "stream" && (
              <Segmented<ActorFilter>
                aria-label="Filter by actor"
                value={actor}
                onValueChange={setActor}
              >
                <SegmentedItem value="everyone">Everyone</SegmentedItem>
                <SegmentedItem value="agents">Agents</SegmentedItem>
                <SegmentedItem value="human">You</SegmentedItem>
                <SegmentedItem value="schedule">Schedule</SegmentedItem>
              </Segmented>
            )}
          </div>
        </PageToolbar>
      }
    >
      {!isEmpty && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card p-3">
          <Select
            label="Target log note"
            value={targetLogId}
            options={logs.map((l) => ({ value: l.id, label: l.title }))}
            onValueChange={setTargetLogId}
          />
          <FormField label="Log entry" labelHidden className="min-w-44 flex-1">
            <Input
              value={logLine}
              onValueChange={setLogLine}
              placeholder="Append timestamped human log line…"
              onKeyDown={(e) => {
                if (e.key === "Enter") appendHumanLog();
              }}
            />
          </FormField>
          <Button onClick={appendHumanLog} disabled={!logLine.trim()}>
            <SendIcon />
            Append
          </Button>
        </div>
      )}

      {needsHand && (
        <AlertCard
          slot="pad-proto-needs-hand"
          tone="warning"
          icon={AlertTriangleIcon}
          title="One change needs a hand"
          action={
            <Button size="sm" variant="outline" onClick={() => setNeedsHand(null)}>
              Dismiss
            </Button>
          }
        >
          {needsHand}
        </AlertCard>
      )}

      {tab === "stream" ? (
        <PageSection
          id="activity-stream"
          title="Timeline"
          description="GET /api/activity already records writes by humans, agents, and schedules. Opening the actor filter turns the Agents page into a full logbook with zero API changes."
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
                  onToggle={() => setExpanded((prev) => ({ ...prev, [item.id]: !prev[item.id] }))}
                  onReview={() => {
                    setItems((prev) =>
                      prev.map((i) => (i.id === item.id ? { ...i, reviewed: true } : i)),
                    );
                    toast.success("Marked session reviewed");
                  }}
                  onUndo={() => undoSession(item)}
                />
              ))}
            </ul>
          )}
        </PageSection>
      ) : (
        <ProjectLogsSection logs={logs} />
      )}
    </Page>
  );
}
