import {
  BookOpenIcon,
  BotIcon,
  HomeIcon,
  PlusIcon,
  ScissorsIcon,
  SlidersHorizontalIcon,
} from "lucide-react";
import { useState } from "react";

import { SPACES, WORKSPACES } from "@/app/ui/components/dev/prototypes/stationery-spaces-data";
import { COVER_SPINE } from "@/app/ui/components/dev/prototypes/stationery-tokens";
import { Button } from "@/shared/ui/components/controls/button";
import { Select } from "@/shared/ui/components/controls/select";
import { RailGroup } from "@/shared/ui/components/frame/rail-group";
import { RailItem } from "@/shared/ui/components/frame/rail-item";
import { ThemeSwitcher } from "@/shared/ui/components/frame/theme-switcher";
import { useWorkspace, WorkspaceRail } from "@/shared/ui/components/frame/workspace-rail";
import { cn } from "@/shared/ui/helpers/utils";

import { VIEW_ICON } from "./rail-icons";
import type { AppCustomization, ShellRoute } from "./state";
import { SAVED_VIEWS } from "./state";

export function FullAppRail({
  workspaceId,
  route,
  custom,
  pileCount,
  unreviewedCount,
  onWorkspaceChange,
  onNavigate,
  onOpenQuickPad,
  onNewNote,
}: {
  workspaceId: string;
  route: ShellRoute;
  custom: AppCustomization;
  pileCount: number;
  unreviewedCount: number;
  onWorkspaceChange: (id: string) => void;
  onNavigate: (next: ShellRoute) => void;
  onOpenQuickPad: () => void;
  onNewNote: () => void;
}) {
  const { closeDrawer } = useWorkspace();
  const [viewsOpen, setViewsOpen] = useState(true);
  const [spacesOpen, setSpacesOpen] = useState(true);
  const spaces = SPACES.filter((s) => s.workspaceId === workspaceId);
  const go = (next: ShellRoute) => {
    closeDrawer();
    onNavigate(next);
  };

  return (
    <WorkspaceRail
      header={
        <>
          <div className="flex items-center justify-between gap-1.5">
            <span className="min-w-0 flex-1 truncate pl-1 text-title font-bold">Scratchpad</span>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                closeDrawer();
                onOpenQuickPad();
              }}
            >
              <ScissorsIcon />
              Jot
            </Button>
            <Button
              size="sm"
              onClick={() => {
                closeDrawer();
                onNewNote();
              }}
            >
              <PlusIcon />
              New
            </Button>
          </div>
          <Select
            label="Workspace"
            value={workspaceId}
            options={WORKSPACES.map((w) => ({
              value: w.id,
              label: w.kind === "shared" ? `${w.name} (${w.members})` : `${w.name} · Private`,
            }))}
            onValueChange={onWorkspaceChange}
            className="w-full"
          />
        </>
      }
      lead={
        <RailGroup>
          <RailItem
            href="#desk"
            icon={<HomeIcon />}
            current={route.page === "desk"}
            onNavigate={() => go({ page: "desk" })}
          >
            Desk (Home)
          </RailItem>
          {custom.railShowPad && (
            <RailItem
              href="#pad"
              icon={<ScissorsIcon />}
              count={pileCount}
              current={route.page === "pad"}
              onNavigate={() => go({ page: "pad" })}
            >
              Waiter’s pad
            </RailItem>
          )}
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
            Activity logbook
          </RailItem>
          <RailItem
            href="#customize"
            icon={<SlidersHorizontalIcon />}
            current={route.page === "customize"}
            onNavigate={() => go({ page: "customize" })}
          >
            Customize app
          </RailItem>
        </>
      }
      footer={
        <div className="flex items-center justify-between gap-2 px-1">
          <span className="text-xs text-muted-foreground">
            Rail: {custom.railPolicy === "auto-focus" ? "Auto-focus" : "Pinned"}
          </span>
          <ThemeSwitcher />
        </div>
      }
    >
      {custom.railShowViews && (
        <RailGroup
          label="Views (7 layouts)"
          count={SAVED_VIEWS.length}
          open={viewsOpen}
          onOpenChange={setViewsOpen}
        >
          {SAVED_VIEWS.map((v) => {
            const Icon = VIEW_ICON[v.layout];
            return (
              <RailItem
                key={v.layout}
                href={`#view-${v.layout}`}
                icon={<Icon />}
                count={v.count}
                current={route.page === "views" && !route.space && route.layout === v.layout}
                onNavigate={() => go({ page: "views", layout: v.layout, title: v.label })}
              >
                {v.label}
              </RailItem>
            );
          })}
        </RailGroup>
      )}
      {custom.railShowNotebooks && (
        <RailGroup
          label="Notebooks"
          count={spaces.length}
          open={spacesOpen}
          onOpenChange={setSpacesOpen}
        >
          {spaces.map((s) => (
            <RailItem
              key={s.id}
              href={`#space-${s.id}`}
              icon={
                <span
                  aria-hidden="true"
                  className={cn("inline-block h-3.5 border-l-4 pl-0.5", COVER_SPINE[s.cover])}
                >
                  <BookOpenIcon className="size-3.5" />
                </span>
              }
              count={s.noteCount}
              current={
                (route.page === "finances" && s.title === "Money") ||
                (route.page === "views" && route.space === s.title)
              }
              onNavigate={() =>
                s.title === "Money"
                  ? go({ page: "finances" })
                  : go({ page: "views", layout: "masonry", space: s.title, title: s.title })
              }
            >
              {s.title}
            </RailItem>
          ))}
        </RailGroup>
      )}
    </WorkspaceRail>
  );
}
