import { PlusIcon, ScissorsIcon, SearchIcon, SlidersHorizontalIcon } from "lucide-react";
import { toast } from "sonner";

import { AgentStrip } from "@/app/ui/components/dev/prototypes/home-notebooks-parts";
import {
  DeskFinancesWidget,
  DeskQuickPadWidget,
} from "@/app/ui/components/dev/prototypes/reimagined-desk-widgets";
import { SPACES, WORKSPACES } from "@/app/ui/components/dev/prototypes/stationery-spaces-data";
import { ChipButton } from "@/shared/ui/components/content/chip";
import { CoverButton } from "@/shared/ui/components/content/clickable-card";
import { MetaBadge } from "@/shared/ui/components/content/meta-badge";
import { Row } from "@/shared/ui/components/content/row";
import { Button } from "@/shared/ui/components/controls/button";
import { Page, PageHeader, PageSection } from "@/shared/ui/components/frame/page";
import { RailToggle } from "@/shared/ui/components/frame/workspace-rail";
import { ListMessage } from "@/shared/ui/components/messages/list-message";

import { StickySlipsSection } from "./desk-slips";
import { NotebookVolumeCard } from "./notebook-volume-card";
import type { AppCustomization, FullNote, ShellRoute, StickySlip } from "./state";

export function DeskScreen({
  workspaceId,
  custom,
  notes,
  slips,
  unreviewed,
  onNavigate,
  onMarkReviewed,
  onAddSlip,
  onPeelSlip,
  onOpenQuickPad,
}: {
  workspaceId: string;
  custom: AppCustomization;
  notes: readonly FullNote[];
  slips: readonly StickySlip[];
  unreviewed: number;
  onNavigate: (next: ShellRoute) => void;
  onMarkReviewed: () => void;
  onAddSlip: (text: string) => void;
  onPeelSlip: (id: string) => void;
  onOpenQuickPad: () => void;
}) {
  const ws = WORKSPACES.find((w) => w.id === workspaceId) ?? WORKSPACES[0]!;
  const spaces = SPACES.filter((s) => s.workspaceId === ws.id);

  const renderSection = (id: string) => {
    switch (id) {
      case "pad":
        return <DeskQuickPadWidget key={id} />;
      case "activity":
        return unreviewed > 0 ? (
          <AgentStrip
            key={id}
            count={unreviewed}
            workspaceName={ws.name}
            onMarkReviewed={onMarkReviewed}
          />
        ) : null;
      case "finances":
        return ws.id === "personal" ? <DeskFinancesWidget key={id} /> : null;
      case "notebooks":
        return (
          <PageSection
            key={id}
            id="shelf-volumes"
            title="Notebook shelf (Spaces)"
            description="Bound volumes for long-lived areas — click one to open its notes or ledger."
          >
            {spaces.length === 0 ? (
              <ListMessage className="p-0">No notebooks in {ws.name} yet.</ListMessage>
            ) : (
              <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {spaces.slice(0, 4).map((s) => (
                  <NotebookVolumeCard
                    key={s.id}
                    space={s}
                    display={custom.notebookDisplay}
                    onOpen={() =>
                      s.title === "Money"
                        ? onNavigate({ page: "finances" })
                        : onNavigate({
                            page: "views",
                            layout: "masonry",
                            space: s.title,
                            title: s.title,
                          })
                    }
                  />
                ))}
              </ul>
            )}
          </PageSection>
        );
      case "desk":
        return (
          <StickySlipsSection
            key={id}
            slips={slips}
            mode={custom.stickiesMode}
            onAddSlip={onAddSlip}
            onPeelSlip={onPeelSlip}
            onOpenNote={(noteId) => onNavigate({ page: "editor", noteId })}
          />
        );
      case "views":
        return (
          <PageSection key={id} id="desk-jump" title="Jump to any layout">
            <div className="flex flex-wrap gap-2">
              {(["list", "grid", "masonry", "table", "board", "sections", "pages"] as const).map(
                (layout) => (
                  <ChipButton key={layout} onClick={() => onNavigate({ page: "views", layout })}>
                    {layout}
                  </ChipButton>
                ),
              )}
            </div>
          </PageSection>
        );
      case "recent":
        return (
          <PageSection key={id} id="desk-recent" title="Recent notes (click to open Editor)">
            <ul className="flex flex-col gap-1">
              {notes.slice(0, 4).map((n) => (
                <Row
                  key={n.id}
                  className="relative flex flex-wrap items-center justify-between gap-2 p-2.5"
                >
                  <CoverButton onClick={() => onNavigate({ page: "editor", noteId: n.id })}>
                    <span className="line-clamp-1">{n.title}</span>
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
      default:
        return null;
    }
  };

  return (
    <Page
      width="wide"
      header={
        <PageHeader
          leading={<RailToggle />}
          title="Desk"
          actions={[
            {
              value: "customize",
              label: "Customize app",
              short: "Customize",
              icon: <SlidersHorizontalIcon />,
            },
            { value: "jot", label: "Quick jot", short: "Jot", icon: <ScissorsIcon /> },
            { value: "new", label: "New note", short: "New", icon: <PlusIcon />, primary: true },
          ]}
          onAction={(a) => {
            if (a === "customize") onNavigate({ page: "customize" });
            else if (a === "jot") onOpenQuickPad();
            else onNavigate({ page: "editor", noteId: "n-plan" });
          }}
        />
      }
    >
      <Button
        variant="outline"
        className="h-10 w-full justify-start gap-2 bg-card px-3 font-normal text-muted-foreground hover:bg-card dark:bg-card dark:hover:bg-card"
        onClick={() => toast("Opens global search / command palette")}
      >
        <SearchIcon className="flex-none" />
        <span className="min-w-0 flex-1 truncate text-left">
          Search {ws.name} notes, tags, or commands…
        </span>
      </Button>
      {custom.homeWidgets.filter((w) => w.enabled).map((w) => renderSection(w.id))}
    </Page>
  );
}
