import {
  BookOpenIcon,
  BotIcon,
  HomeIcon,
  Link2Icon,
  NotebookPenIcon,
  SlidersHorizontalIcon,
  Trash2Icon,
} from "lucide-react";
import { useState } from "react";

import { SPACES } from "@/app/ui/components/dev/prototypes/stationery-spaces-data";
import { COVER_SPINE } from "@/app/ui/components/dev/prototypes/stationery-tokens";
import { RailGroup } from "@/shared/ui/components/frame/rail-group";
import { RailItem } from "@/shared/ui/components/frame/rail-item";
import { ThemeSwitcher } from "@/shared/ui/components/frame/theme-switcher";
import { useWorkspace, WorkspaceRail } from "@/shared/ui/components/frame/workspace-rail";
import { cn } from "@/shared/ui/helpers/utils";

import { RailHeader } from "./rail-header";
import { VIEW_ICON } from "./rail-icons";
import type { FullNote, ShellRoute } from "./state";
import { SAVED_VIEWS } from "./state";

export function FullAppRail({
  workspaceId,
  route,
  notes,
  ledgerCount,
  pileCount,
  unreviewedCount,
  sharedCount,
  trashCount,
  onWorkspaceChange,
  onNavigate,
  onOpenCommand,
}: {
  workspaceId: string;
  route: ShellRoute;
  notes: readonly FullNote[];
  ledgerCount: number;
  pileCount: number;
  unreviewedCount: number;
  sharedCount: number;
  trashCount: number;
  onWorkspaceChange: (id: string) => void;
  onNavigate: (next: ShellRoute) => void;
  onOpenCommand: () => void;
}) {
  const { closeDrawer } = useWorkspace();
  const [spacesOpen, setSpacesOpen] = useState(true);
  const [viewsOpen, setViewsOpen] = useState(true);
  const spaces = SPACES.filter((s) => s.workspaceId === workspaceId);

  const go = (next: ShellRoute) => {
    closeDrawer();
    onNavigate(next);
  };

  return (
    <WorkspaceRail
      header={
        <RailHeader
          workspaceId={workspaceId}
          onWorkspaceChange={onWorkspaceChange}
          onOpenCommand={() => {
            closeDrawer();
            onOpenCommand();
          }}
        />
      }
      lead={
        <RailGroup>
          <RailItem
            href="#desk"
            icon={<HomeIcon />}
            current={route.page === "desk"}
            onNavigate={() => go({ page: "desk" })}
          >
            Desk
          </RailItem>
          <RailItem
            href="#jot"
            icon={<NotebookPenIcon />}
            count={pileCount}
            current={route.page === "jot"}
            onNavigate={() => go({ page: "jot" })}
          >
            Quick jot
          </RailItem>
        </RailGroup>
      }
      utilities={
        <>
          <RailItem
            href="#activity"
            icon={<BotIcon />}
            count={unreviewedCount}
            current={route.page === "activity"}
            onNavigate={() => go({ page: "activity" })}
          >
            Activity
          </RailItem>
          <RailItem
            href="#shared"
            icon={<Link2Icon />}
            count={sharedCount}
            current={route.page === "shared"}
            onNavigate={() => go({ page: "shared" })}
          >
            Shared
          </RailItem>
          <RailItem
            href="#trash"
            icon={<Trash2Icon />}
            count={trashCount}
            current={route.page === "trash"}
            onNavigate={() => go({ page: "trash" })}
          >
            Trash
          </RailItem>
          <RailItem
            href="#customize"
            icon={<SlidersHorizontalIcon />}
            current={route.page === "customize"}
            onNavigate={() => go({ page: "customize" })}
          >
            Customize Desk
          </RailItem>
        </>
      }
      footer={
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="inline-block size-1.5 rounded-full bg-success" />
            Online
          </span>
          <span className="font-mono text-label">v0.590</span>
          <ThemeSwitcher className="ml-auto" />
        </div>
      }
    >
      <RailGroup
        label="Notebooks"
        count={spaces.length}
        open={spacesOpen}
        onOpenChange={setSpacesOpen}
      >
        {spaces.map((s) => {
          const isMoney = s.title === "Money";
          const count = isMoney
            ? ledgerCount
            : notes.filter((n) => n.space === s.title).length || s.noteCount;
          const active = route.page === "views" && route.space === s.title;
          return (
            <RailItem
              key={s.id}
              href={`#notebook-${s.id}`}
              icon={
                <span
                  aria-hidden="true"
                  className={cn(
                    "inline-flex size-4 items-center justify-center rounded-sm border-l-2 bg-muted/60",
                    COVER_SPINE[s.cover],
                  )}
                >
                  <BookOpenIcon className="size-2.5" />
                </span>
              }
              count={count}
              current={active}
              onNavigate={() =>
                go({
                  page: "views",
                  layout: isMoney ? "dashboard" : "pages",
                  space: s.title,
                  title: s.title,
                })
              }
            >
              {s.title}
            </RailItem>
          );
        })}
      </RailGroup>
      <RailGroup
        label="Views"
        count={SAVED_VIEWS.length}
        open={viewsOpen}
        onOpenChange={setViewsOpen}
      >
        {SAVED_VIEWS.map((v) => {
          const Icon = VIEW_ICON[v.layout];
          const active = route.page === "views" && route.layout === v.layout && !route.space;
          return (
            <RailItem
              key={v.label}
              href={`#view-${v.layout}`}
              icon={<Icon />}
              current={active}
              onNavigate={() => go({ page: "views", layout: v.layout, title: v.label })}
            >
              {v.label}
            </RailItem>
          );
        })}
      </RailGroup>
    </WorkspaceRail>
  );
}
