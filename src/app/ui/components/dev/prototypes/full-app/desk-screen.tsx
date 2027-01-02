import { NotebookPenIcon, SearchIcon, SlidersHorizontalIcon } from "lucide-react";

import {
  BRL,
  entryInBrl,
  type LedgerEntry,
} from "@/app/ui/components/dev/prototypes/finances-data";
import { SPACES, WORKSPACES } from "@/app/ui/components/dev/prototypes/stationery-spaces-data";
import { ChipButton } from "@/shared/ui/components/content/chip";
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
  onOpenNote,
  onOpenCommand,
  onMarkReviewed,
  onAddSlip,
  onPeelSlip,
  onQuickCapture,
  onOpenQuickJot,
}: {
  workspaceId: string;
  custom: AppCustomization;
  notes: readonly FullNote[];
  slips: readonly StickySlip[];
  ledger: readonly LedgerEntry[];
  unreviewed: number;
  onNavigate: (next: ShellRoute) => void;
  onOpenNote: (id: string) => void;
  onOpenCommand: () => void;
  onMarkReviewed: () => void;
  onAddSlip: (text: string) => void;
  onPeelSlip: (id: string) => void;
  onQuickCapture: (mode: "jot" | "log" | "money", text: string) => void;
  onOpenQuickJot: () => void;
}) {
  const ws = WORKSPACES.find((w) => w.id === workspaceId) ?? WORKSPACES[0]!;
  const spaces = SPACES.filter((s) => s.workspaceId === ws.id);
  const balance = ledger.reduce((sum, e) => sum + entryInBrl(e, 5.4), 0);

  const renderSection = (id: string) => {
    switch (id) {
      case "pad":
        return (
          <DeskPadSection
            key={id}
            onOpenPad={() => onNavigate({ page: "jot" })}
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
          <DeskFinancesSection
            key={id}
            ledger={ledger}
            onNavigate={onNavigate}
            onOpenNote={onOpenNote}
          />
        ) : null;
      case "notebooks":
        return (
          <PageSection key={id} id="shelf-volumes" title="Notebook shelf">
            {spaces.length === 0 ? (
              <ListMessage className="p-0">No notebooks in {ws.name} yet.</ListMessage>
            ) : (
              <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {spaces.slice(0, 4).map((s) => {
                  const isMoney = s.title === "Money";
                  return (
                    <NotebookVolumeCard
                      key={s.id}
                      space={
                        isMoney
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
                        onNavigate({
                          page: "views",
                          layout: isMoney ? "dashboard" : "pages",
                          space: s.title,
                          title: s.title,
                        })
                      }
                    />
                  );
                })}
              </ul>
            )}
          </PageSection>
        );
      case "stickies":
        return (
          <StickySlipsSection
            key={id}
            slips={slips}
            mode={custom.stickiesMode}
            onAddSlip={onAddSlip}
            onPeelSlip={onPeelSlip}
            onOpenNote={onOpenNote}
          />
        );
      case "recent":
        return <DeskRecentSection key={id} notes={notes} onOpenNote={onOpenNote} />;
      case "views":
        return (
          <PageSection key={id} id="desk-views" title="Saved views">
            <div className="flex flex-wrap gap-1.5">
              {SAVED_VIEWS.map((v) => (
                <ChipButton
                  key={v.label}
                  onClick={() => onNavigate({ page: "views", layout: v.layout, title: v.label })}
                >
                  {v.label}
                </ChipButton>
              ))}
            </div>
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
            { value: "jot", label: "Quick jot", short: "Jot", icon: <NotebookPenIcon /> },
            {
              value: "customize",
              label: "Customize Desk",
              short: "Desk",
              icon: <SlidersHorizontalIcon />,
            },
          ]}
          onAction={(a) => (a === "jot" ? onOpenQuickJot() : onNavigate({ page: "customize" }))}
        />
      }
    >
      <button
        type="button"
        onClick={onOpenCommand}
        className="flex h-10 w-full items-center gap-2 rounded-lg border border-border bg-card px-3 text-sm text-muted-foreground transition-colors hover:border-foreground/25 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <SearchIcon aria-hidden="true" className="size-4 flex-none" />
        <span className="min-w-0 flex-1 truncate text-left">
          Jump to a note, notebook, view, or type &gt; for commands…
        </span>
        <kbd className="rounded-sm border border-border bg-muted px-1.5 py-0.5 font-mono text-label text-muted-foreground max-wide:hidden">
          ⌘K
        </kbd>
      </button>
      {custom.homeWidgets.filter((w) => w.enabled).map((w) => renderSection(w.id))}
    </Page>
  );
}
