import { PlusIcon, ScissorsIcon, SearchIcon, SlidersHorizontalIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/shared/ui/components/controls/button";
import { Page, PageHeader } from "@/shared/ui/components/frame/page";
import { RailToggle } from "@/shared/ui/components/frame/workspace-rail";

import { WorkspaceToolbar } from "./home-notebooks-footer";
import { AgentStrip } from "./home-notebooks-parts";
import {
  DESK_PRESETS,
  type DeskPresetName,
  type DeskStickiesStyle,
  type DeskWidgetConfig,
  type DeskWidgetId,
  type NotebookDisplayOpts,
} from "./reimagined-data";
import { DeskCustomizerPanel } from "./reimagined-desk-customizer";
import { DeskActiveWidget, DeskRecentWidget, DeskViewsWidget } from "./reimagined-desk-extra";
import {
  DeskFinancesWidget,
  DeskNotebooksWidget,
  DeskQuickPadWidget,
} from "./reimagined-desk-widgets";
import type { PrototypeProps } from "./starter";
import { PINS, RECENT_NOTES, type SamplePin, VIEWS } from "./stationery-pins-data";
import { SPACES, WORKSPACES } from "./stationery-spaces-data";

/**
 * Reimagined Home ("Desk"): decoupled from legacy Pins/Spaces overlap. Synced per user/workspace
 * widget dashboard where the user toggles/reorders sections, picks Notebook card properties,
 * switches Active Desk between Pinterest masonry / grid / rows, and accesses Waiter's pad fast.
 */
export function ReimaginedDeskPrototype({ bare = false, state = "balanced" }: PrototypeProps) {
  const isEmpty = state === "empty";
  const presetKey: DeskPresetName =
    state === "power-user" || state === "minimal" ? state : "balanced";
  const preset = DESK_PRESETS[presetKey];

  const [workspaceId, setWorkspaceId] = useState("personal");
  const [customizing, setCustomizing] = useState(false);
  const [widgets, setWidgets] = useState<DeskWidgetConfig[]>(() => preset.widgets);
  const [notebooks, setNotebooks] = useState<NotebookDisplayOpts>(() => preset.notebooks);
  const [stickiesStyle, setStickiesStyle] = useState<DeskStickiesStyle>(preset.stickiesStyle);
  const [deskItems, setDeskItems] = useState<SamplePin[]>(() =>
    isEmpty ? [] : PINS.slice(0, 6).concat(PINS.slice(8)),
  );
  const [agentReviewed, setAgentReviewed] = useState(false);

  const workspace = WORKSPACES.find((w) => w.id === workspaceId) ?? WORKSPACES[0]!;
  const spaces = isEmpty ? [] : SPACES.filter((s) => s.workspaceId === workspace.id);
  const active = isEmpty ? [] : deskItems.filter((p) => p.workspaceId === workspace.id);
  const views = isEmpty ? [] : VIEWS.filter((v) => v.workspaceId === workspace.id);
  const recent = isEmpty ? [] : RECENT_NOTES.filter((n) => n.workspaceId === workspace.id);
  const unreviewed =
    isEmpty || agentReviewed
      ? 0
      : workspace.id === "personal"
        ? 3
        : workspace.id === "studio"
          ? 1
          : 0;

  const toggleWidget = (id: DeskWidgetId, enabled: boolean) =>
    setWidgets((prev) => prev.map((w) => (w.id === id ? { ...w, enabled } : w)));

  const moveWidget = (id: DeskWidgetId, delta: -1 | 1) =>
    setWidgets((prev) => {
      const idx = prev.findIndex((w) => w.id === id);
      const target = idx + delta;
      if (idx < 0 || target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(idx, 1);
      copy.splice(target, 0, moved!);
      return copy;
    });

  const renderWidget = (id: DeskWidgetId) => {
    switch (id) {
      case "pad":
        return <DeskQuickPadWidget key={id} />;
      case "activity":
        return unreviewed > 0 ? (
          <AgentStrip
            key={id}
            count={unreviewed}
            workspaceName={workspace.name}
            onMarkReviewed={() => {
              setAgentReviewed(true);
              toast.success("Marked agent changes reviewed");
            }}
          />
        ) : null;
      case "finances":
        return workspace.id === "personal" && !isEmpty ? <DeskFinancesWidget key={id} /> : null;
      case "notebooks":
        return <DeskNotebooksWidget key={id} spaces={spaces} opts={notebooks} />;
      case "desk":
        return (
          <DeskActiveWidget
            key={id}
            items={active}
            style={stickiesStyle}
            onRemove={(rmId) => {
              setDeskItems((prev) => prev.filter((p) => p.id !== rmId));
              toast("Removed from Active Desk (note stays in its Notebook)");
            }}
          />
        );
      case "views":
        return <DeskViewsWidget key={id} views={views} />;
      case "recent":
        return (
          <DeskRecentWidget
            key={id}
            recent={recent}
            onAddToDesk={(title) => toast.success(`Added “${title}” to Active Desk`)}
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
          leading={bare ? undefined : <RailToggle />}
          title="Desk"
          actions={[
            {
              value: "customize",
              label: customizing ? "Done customizing" : "Customize desk",
              short: "Customize",
              icon: <SlidersHorizontalIcon />,
            },
            { value: "jot", label: "Quick jot", short: "Jot", icon: <ScissorsIcon /> },
            { value: "new", label: "New note", short: "New", icon: <PlusIcon />, primary: true },
          ]}
          onAction={(action) => {
            if (action === "customize") setCustomizing((open) => !open);
            else if (action === "jot") toast("Opens global Waiter’s pad drawer");
            else toast("Starts a new note");
          }}
        />
      }
      toolbar={<WorkspaceToolbar workspace={workspace} onSelect={setWorkspaceId} />}
    >
      <Button
        variant="outline"
        className="h-10 w-full justify-start gap-2 bg-card px-3 font-normal text-muted-foreground hover:bg-card dark:bg-card dark:hover:bg-card"
        onClick={() => toast("Opens search across this workspace")}
      >
        <SearchIcon className="flex-none" />
        <span className="min-w-0 flex-1 truncate text-left">
          Search {workspace.name} notes, tags, or commands…
        </span>
      </Button>

      {customizing && (
        <DeskCustomizerPanel
          widgets={widgets}
          notebooks={notebooks}
          stickiesStyle={stickiesStyle}
          onToggleWidget={toggleWidget}
          onMoveWidget={moveWidget}
          onNotebooksChange={setNotebooks}
          onStickiesStyleChange={setStickiesStyle}
          onClose={() => setCustomizing(false)}
        />
      )}

      {widgets.filter((w) => w.enabled).map((w) => renderWidget(w.id))}
    </Page>
  );
}
