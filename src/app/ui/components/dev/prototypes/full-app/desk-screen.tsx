import { PlusIcon, ScissorsIcon, SearchIcon, SlidersHorizontalIcon } from "lucide-react";
import { useState } from "react";

import {
  BRL,
  entryInBrl,
  type LedgerEntry,
} from "@/app/ui/components/dev/prototypes/finances-data";
import { SPACES, WORKSPACES } from "@/app/ui/components/dev/prototypes/stationery-spaces-data";
import { ChipButton } from "@/shared/ui/components/content/chip";
import { Input } from "@/shared/ui/components/controls/text-input";
import { Page, PageHeader, PageSection } from "@/shared/ui/components/frame/page";
import { RailToggle } from "@/shared/ui/components/frame/workspace-rail";
import { ListMessage } from "@/shared/ui/components/messages/list-message";

import { StickySlipsSection } from "./desk-slips";
import {
  DeskAgentBanner,
  DeskFinancesSection,
  DeskPadSection,
  DeskRecentSection,
} from "./desk-widgets";
import { NotebookVolumeCard } from "./notebook-volume-card";
import type { AppCustomization, FullNote, ShellRoute, StickySlip } from "./state";
import { SAVED_VIEWS } from "./state";

export function DeskScreen({
  workspaceId,
  custom,
  notes,
  slips,
  ledger,
  unreviewed,
  onNavigate,
  onMarkReviewed,
  onAddSlip,
  onPeelSlip,
  onQuickCapture,
  onOpenQuickPad,
  onNewNote,
}: {
  workspaceId: string;
  custom: AppCustomization;
  notes: readonly FullNote[];
  slips: readonly StickySlip[];
  ledger: readonly LedgerEntry[];
  unreviewed: number;
  onNavigate: (next: ShellRoute) => void;
  onMarkReviewed: () => void;
  onAddSlip: (text: string) => void;
  onPeelSlip: (id: string) => void;
  onQuickCapture: (mode: "jot" | "log" | "money", text: string) => void;
  onOpenQuickPad: () => void;
  onNewNote: () => void;
}) {
  const [search, setSearch] = useState("");
  const ws = WORKSPACES.find((w) => w.id === workspaceId) ?? WORKSPACES[0]!;
  const spaces = SPACES.filter((s) => s.workspaceId === ws.id);
  const balance = ledger.reduce((sum, e) => sum + entryInBrl(e, 5.4), 0);

  const renderSection = (id: string) => {
    switch (id) {
      case "pad":
        return (
          <DeskPadSection
            key={id}
            onOpenPad={() => onNavigate({ page: "pad" })}
            onQuickCapture={onQuickCapture}
          />
        );
      case "activity":
        return unreviewed > 0 ? (
          <DeskAgentBanner
            key={id}
            count={unreviewed}
            workspaceName={ws.name}
            onReview={() => onNavigate({ page: "activity", actor: "agents" })}
            onMarkReviewed={onMarkReviewed}
          />
        ) : null;
      case "finances":
        return ws.id === "personal" ? (
          <DeskFinancesSection key={id} ledger={ledger} onNavigate={onNavigate} />
        ) : null;
      case "notebooks":
        return (
          <PageSection key={id} id="shelf-volumes" title="Notebook shelf (Spaces)">
            {spaces.length === 0 ? (
              <ListMessage className="p-0">No notebooks in {ws.name} yet.</ListMessage>
            ) : (
              <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {spaces.slice(0, 4).map((s) => (
                  <NotebookVolumeCard
                    key={s.id}
                    space={
                      s.title === "Money"
                        ? {
                            ...s,
                            noteCount: ledger.length,
                            metric: {
                              label: "Balance",
                              value: BRL.format(balance),
                              tone: "success",
                            },
                          }
                        : {
                            ...s,
                            noteCount:
                              notes.filter((n) => n.space === s.title).length || s.noteCount,
                          }
                    }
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
          <PageSection key={id} id="desk-jump" title="Saved views">
            <div className="flex flex-wrap gap-2">
              {SAVED_VIEWS.map((v) => (
                <ChipButton
                  key={v.layout}
                  onClick={() => onNavigate({ page: "views", layout: v.layout, title: v.label })}
                >
                  {v.label}
                </ChipButton>
              ))}
            </div>
          </PageSection>
        );
      case "recent":
        return (
          <DeskRecentSection
            key={id}
            notes={notes}
            onOpenNote={(noteId) => onNavigate({ page: "editor", noteId })}
          />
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
              label: "Customize",
              short: "Customize",
              icon: <SlidersHorizontalIcon />,
            },
            { value: "jot", label: "Quick jot", short: "Jot", icon: <ScissorsIcon /> },
            { value: "new", label: "New note", short: "New", icon: <PlusIcon />, primary: true },
          ]}
          onAction={(a) => {
            if (a === "customize") onNavigate({ page: "customize" });
            else if (a === "jot") onOpenQuickPad();
            else onNewNote();
          }}
        />
      }
    >
      <div className="relative flex items-center">
        <SearchIcon
          aria-hidden="true"
          className="pointer-events-none absolute left-3 size-4 text-muted-foreground"
        />
        <Input
          aria-label="Search workspace"
          className="h-10 bg-card pl-9"
          value={search}
          onValueChange={setSearch}
          placeholder={`Search ${ws.name} notes, tags, or spaces and press Enter…`}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              onNavigate({ page: "views", layout: "list", query: search.trim(), title: "Search" });
            }
          }}
        />
      </div>
      {custom.homeWidgets.filter((w) => w.enabled).map((w) => renderSection(w.id))}
    </Page>
  );
}
