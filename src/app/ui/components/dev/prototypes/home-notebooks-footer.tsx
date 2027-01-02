import {
  Building2Icon,
  KanbanIcon,
  LayoutGridIcon,
  ListIcon,
  LockIcon,
  PinIcon,
  TableIcon,
  UsersIcon,
} from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/shared/ui/components/content/badge";
import { ChipButton } from "@/shared/ui/components/content/chip";
import { CoverButton } from "@/shared/ui/components/content/clickable-card";
import { MetaBadge } from "@/shared/ui/components/content/meta-badge";
import { Row } from "@/shared/ui/components/content/row";
import { Button } from "@/shared/ui/components/controls/button";
import { Segmented, SegmentedItem } from "@/shared/ui/components/controls/choice";
import { PageSection, PageToolbar } from "@/shared/ui/components/frame/page";
import { ListMessage } from "@/shared/ui/components/messages/list-message";

import type { SampleRecentNote, SampleView } from "./stationery-pins-data";
import { type SampleWorkspace, WORKSPACES } from "./stationery-spaces-data";

const VIEW_ICON = {
  table: TableIcon,
  board: KanbanIcon,
  grid: LayoutGridIcon,
  list: ListIcon,
} as const;

export function WorkspaceToolbar({
  workspace,
  onSelect,
}: {
  workspace: SampleWorkspace;
  onSelect: (id: string) => void;
}) {
  return (
    <PageToolbar aria-label="Workspace switcher">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            {workspace.kind === "personal" ? (
              <LockIcon aria-hidden="true" className="size-3.5" />
            ) : (
              <Building2Icon aria-hidden="true" className="size-3.5 text-primary" />
            )}
            Workspace
          </span>
          <Segmented aria-label="Current workspace" value={workspace.id} onValueChange={onSelect}>
            {WORKSPACES.map((ws) => (
              <SegmentedItem key={ws.id} value={ws.id}>
                {ws.name}
              </SegmentedItem>
            ))}
          </Segmented>
        </div>
        {workspace.kind === "shared" ? (
          <Badge variant="secondary">
            <UsersIcon aria-hidden="true" className="size-3" />
            {workspace.members} members · {workspace.role}
          </Badge>
        ) : (
          <MetaBadge variant="muted">Private · only you + your agents</MetaBadge>
        )}
      </div>
    </PageToolbar>
  );
}

export function HomeFooterSections({
  direction,
  views,
  recent,
  onPin,
}: {
  direction: "a" | "b";
  views: readonly SampleView[];
  recent: readonly SampleRecentNote[];
  onPin: (title: string) => void;
}) {
  return (
    <>
      <PageSection id={`views-${direction}`} title="Saved views">
        {views.length === 0 ? (
          <ListMessage className="p-0">No saved views yet.</ListMessage>
        ) : (
          <div className="flex flex-wrap gap-2">
            <ChipButton onClick={() => toast("Opens All notes")}>
              <ListIcon aria-hidden="true" className="size-3.5" />
              All notes
            </ChipButton>
            {views.map((view) => {
              const Icon = VIEW_ICON[view.layout];
              return (
                <ChipButton key={view.id} onClick={() => toast(`Opens view “${view.name}”`)}>
                  <Icon aria-hidden="true" className="size-3.5" />
                  {view.name}
                  <span className="text-muted-foreground tabular-nums">{view.count}</span>
                </ChipButton>
              );
            })}
          </div>
        )}
      </PageSection>
      <PageSection id={`recent-${direction}`} title="Recent">
        {recent.length === 0 ? (
          <ListMessage className="p-0">No notes yet.</ListMessage>
        ) : (
          <ul className="flex flex-col gap-1">
            {recent.map((note) => (
              <Row
                key={note.id}
                className="relative flex flex-wrap items-center justify-between gap-2 p-2.5"
              >
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <CoverButton onClick={() => toast(`Opens “${note.title}”`)}>
                    <span className="line-clamp-1">{note.title}</span>
                  </CoverButton>
                  <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                    {note.space && <MetaBadge variant="muted">{note.space}</MetaBadge>}
                    {note.author !== "You" && (
                      <MetaBadge variant="secondary">{note.author}</MetaBadge>
                    )}
                    {note.progress && (
                      <span className="tabular-nums">
                        {note.progress.done}/{note.progress.total} tasks
                      </span>
                    )}
                    <span className="tabular-nums">{note.updated}</span>
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  className="relative z-10 flex-none"
                  onClick={() => onPin(note.title)}
                >
                  <PinIcon />
                  Pin
                </Button>
              </Row>
            ))}
          </ul>
        )}
      </PageSection>
    </>
  );
}
