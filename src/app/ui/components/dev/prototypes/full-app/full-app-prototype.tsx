import { PanelLeftOpenIcon } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { ActivityLogbookPrototype } from "@/app/ui/components/dev/prototypes/activity-logbook";
import { FinancesDashboardPrototype } from "@/app/ui/components/dev/prototypes/finances-dashboard";
import { ReimaginedPadPrototype } from "@/app/ui/components/dev/prototypes/reimagined-pad";
import type { PrototypeProps } from "@/app/ui/components/dev/prototypes/starter";
import { Button } from "@/shared/ui/components/controls/button";
import { Workspace } from "@/shared/ui/components/frame/workspace-rail";

import { FullAppRail } from "./app-rail";
import { CustomizeScreen } from "./customize-screen";
import { DeskScreen } from "./desk-screen";
import { EditorScreen } from "./editor-screen";
import { QuickPadDrawer } from "./quick-pad-drawer";
import {
  type AppCustomization,
  FULL_NOTES,
  type FullNote,
  INITIAL_CUSTOMIZATION,
  INITIAL_SLIPS,
  type ShellRoute,
  type StickySlip,
} from "./state";
import { ViewsScreen } from "./views-screen";

const FOCUS_LAYOUTS = new Set(["table", "board"]);

/**
 * Full-app interactive prototype: real Workspace + collapsible Rail + Home (Desk) + all 7 note
 * layouts (List, Index Grid, Pinterest Masonry, Table, Board, Sections, Pages) + customizable
 * Note Editor + Finances + Activity + Waiter's Pad + global Customize App.
 */
export function FullAppPrototype({ state = "balanced" }: PrototypeProps) {
  const seq = useRef(1);
  const [workspaceId, setWorkspaceId] = useState("personal");
  const [route, setRoute] = useState<ShellRoute>(() =>
    state === "editor"
      ? { page: "editor", noteId: "n-plan" }
      : state === "layouts"
        ? { page: "views", layout: "masonry", title: "All notes" }
        : { page: "desk" },
  );
  const [custom, setCustom] = useState<AppCustomization>(() => ({
    ...INITIAL_CUSTOMIZATION,
    railPolicy: state === "auto-focus" ? "auto-focus" : "always",
  }));
  const [notes, setNotes] = useState<FullNote[]>(() => [...FULL_NOTES]);
  const [slips, setSlips] = useState<StickySlip[]>(() => [...INITIAL_SLIPS]);
  const [pileCount, setPileCount] = useState(4);
  const [unreviewed, setUnreviewed] = useState(3);
  const [quickPadOpen, setQuickPadOpen] = useState(false);
  const [pinRailOverride, setPinRailOverride] = useState(false);

  const patchCustom = (patch: Partial<AppCustomization>) =>
    setCustom((prev) => ({ ...prev, ...patch }));

  const autoHideRail =
    !pinRailOverride &&
    custom.railPolicy === "auto-focus" &&
    (route.page === "editor" ||
      route.page === "finances" ||
      (route.page === "views" && FOCUS_LAYOUTS.has(route.layout)));

  const currentNote =
    route.page === "editor" ? (notes.find((n) => n.id === route.noteId) ?? notes[0]!) : notes[0]!;

  return (
    <div className="flex h-full min-h-0 flex-col">
      {autoHideRail && (
        <div className="flex flex-none flex-wrap items-center justify-between gap-2 border-b border-border bg-rail px-3 py-1.5 text-xs">
          <span className="text-muted-foreground">
            Auto-focus mode folded the sidebar to give this layout full width.
          </span>
          <div className="flex items-center gap-1.5">
            <Button size="sm" variant="outline" onClick={() => setPinRailOverride(true)}>
              <PanelLeftOpenIcon />
              Show sidebar
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setRoute({ page: "desk" })}>
              Back to Desk
            </Button>
          </div>
        </div>
      )}
      <div className="min-h-0 flex-1">
        <Workspace>
          {!autoHideRail && (
            <FullAppRail
              workspaceId={workspaceId}
              route={route}
              custom={custom}
              pileCount={pileCount}
              unreviewedCount={unreviewed}
              onWorkspaceChange={setWorkspaceId}
              onNavigate={setRoute}
              onOpenQuickPad={() => setQuickPadOpen(true)}
              onNewNote={() => setRoute({ page: "editor", noteId: "n-plan" })}
            />
          )}

          {route.page === "desk" ? (
            <DeskScreen
              workspaceId={workspaceId}
              custom={custom}
              notes={notes}
              slips={slips}
              unreviewed={unreviewed}
              onNavigate={setRoute}
              onMarkReviewed={() => {
                setUnreviewed(0);
                toast.success("Marked agent changes reviewed");
              }}
              onAddSlip={(text) => {
                setSlips((prev) => [{ id: `sl-${seq.current++}`, text, tone: "amber" }, ...prev]);
                toast.success("Stuck slip to Desk");
              }}
              onPeelSlip={(id) => {
                setSlips((prev) => prev.filter((s) => s.id !== id));
                toast("Peeled slip off Desk");
              }}
              onOpenQuickPad={() => setQuickPadOpen(true)}
            />
          ) : route.page === "views" ? (
            <ViewsScreen
              layout={route.layout}
              spaceFilter={route.space ?? "all"}
              title={route.title ?? (route.space ? route.space : "Notes & Views")}
              notes={notes}
              onLayoutChange={(layout) => setRoute({ ...route, layout })}
              onSpaceChange={(space) =>
                setRoute({ ...route, space: space === "all" ? undefined : space })
              }
              onOpenNote={(noteId) => setRoute({ page: "editor", noteId })}
              onNewNote={() => setRoute({ page: "editor", noteId: "n-plan" })}
            />
          ) : route.page === "editor" ? (
            <EditorScreen
              note={currentNote}
              allNotes={notes}
              custom={custom}
              onCustomChange={patchCustom}
              onBack={() => setRoute({ page: "desk" })}
              onOpenNote={(noteId) => setRoute({ page: "editor", noteId })}
              onUpdateBody={(id, body) =>
                setNotes((prev) => prev.map((n) => (n.id === id ? { ...n, body } : n)))
              }
              onStickToDesk={(note) => {
                setSlips((prev) => [
                  {
                    id: `sl-${seq.current++}`,
                    text: note.title,
                    tone: note.tone,
                    linkedNoteId: note.id,
                  },
                  ...prev,
                ]);
                toast.success(`Stuck “${note.title}” as a Desk slip`);
              }}
            />
          ) : route.page === "pad" ? (
            <ReimaginedPadPrototype />
          ) : route.page === "finances" ? (
            <FinancesDashboardPrototype />
          ) : route.page === "activity" ? (
            <ActivityLogbookPrototype />
          ) : (
            <CustomizeScreen custom={custom} onChange={patchCustom} />
          )}
        </Workspace>
      </div>

      <QuickPadDrawer
        open={quickPadOpen}
        onOpenChange={setQuickPadOpen}
        onTearOff={(preset, text) => {
          if (preset.mode === "pile") setPileCount((n) => n + 1);
          if (preset.mode === "append") {
            setNotes((prev) =>
              prev.map((n) =>
                n.id === "n-log" ? { ...n, body: `Now [You] — ${text}\n${n.body}` } : n,
              ),
            );
          }
        }}
      />
    </div>
  );
}
