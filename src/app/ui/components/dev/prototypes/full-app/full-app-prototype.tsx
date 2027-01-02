import { PanelLeftOpenIcon } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/shared/ui/components/controls/button";
import { Workspace } from "@/shared/ui/components/frame/workspace-rail";

import { FullAppRail } from "./app-rail";
import { CustomizeScreen } from "./customize-screen";
import { DeskScreen } from "./desk-screen";
import { EditorScreen } from "./editor-screen";
import { LivePadScreen } from "./live-pad-screen";
import { LiveActivityScreen, LiveFinancesScreen, LiveTrashScreen } from "./live-pages";
import { QuickPadDrawer } from "./quick-pad-drawer";
import type { FullNote } from "./state";
import { useFullAppState } from "./use-full-app";
import { ViewsScreen } from "./views-screen";

const FOCUS_LAYOUTS = new Set(["table", "board"]);

/** Realistic full-app interactive prototype: every click navigates to the real screen over one live state. */
export function FullAppPrototype() {
  const s = useFullAppState();
  const { route } = s;
  const unreviewed = s.activity.filter((a) => a.actorKind === "agent" && !a.reviewed).length;
  const autoHideRail =
    !s.pinRail &&
    s.custom.railPolicy === "auto-focus" &&
    (route.page === "editor" ||
      route.page === "finances" ||
      (route.page === "views" && FOCUS_LAYOUTS.has(route.layout)));
  const currentNote =
    route.page === "editor"
      ? (s.notes.find((n) => n.id === route.noteId) ?? s.notes[0]!)
      : s.notes[0]!;

  return (
    <div className="flex h-full min-h-0 flex-col">
      {autoHideRail && (
        <div className="flex flex-none flex-wrap items-center justify-between gap-2 border-b border-border bg-rail px-3 py-1.5 text-xs">
          <span className="text-muted-foreground">
            Auto-focus folded the sidebar for this view.
          </span>
          <div className="flex items-center gap-1.5">
            <Button size="sm" variant="outline" onClick={() => s.setPinRail(true)}>
              <PanelLeftOpenIcon />
              Show sidebar
            </Button>
            <Button size="sm" variant="ghost" onClick={() => s.go({ page: "desk" })}>
              Back to Desk
            </Button>
          </div>
        </div>
      )}
      <div className="min-h-0 flex-1">
        <Workspace>
          {!autoHideRail && (
            <FullAppRail
              workspaceId={s.workspaceId}
              route={s.route}
              custom={s.custom}
              notes={s.notes}
              pileCount={s.pile.length}
              unreviewedCount={unreviewed}
              trashCount={s.trash.length}
              onWorkspaceChange={s.setWorkspaceId}
              onNavigate={s.go}
              onOpenQuickPad={() => s.setQuickPadOpen(true)}
              onNewNote={() => s.createNote()}
            />
          )}
          {s.route.page === "desk" ? (
            <DeskScreen
              workspaceId={s.workspaceId}
              custom={s.custom}
              notes={s.notes}
              slips={s.slips}
              ledger={s.ledger}
              unreviewed={unreviewed}
              onNavigate={s.go}
              onMarkReviewed={() => s.setActivity((p) => p.map((a) => ({ ...a, reviewed: true })))}
              onAddSlip={(text) =>
                s.setSlips((p) => [{ id: `sl-${s.seq.current++}`, text, tone: "amber" }, ...p])
              }
              onPeelSlip={(id) => s.setSlips((p) => p.filter((x) => x.id !== id))}
              onQuickCapture={(mode, text) =>
                s.handleCapture(
                  {
                    id: "desk",
                    name: mode,
                    mode: mode === "jot" ? "pile" : mode === "log" ? "append" : "expense",
                    target: mode,
                    tags: [mode],
                    placeholder: "",
                    quickAccess: true,
                  },
                  text,
                )
              }
              onOpenQuickPad={() => s.setQuickPadOpen(true)}
              onNewNote={() => s.createNote()}
            />
          ) : route.page === "views" ? (
            <ViewsScreen
              layout={route.layout}
              spaceFilter={route.space ?? "all"}
              query={route.query ?? ""}
              title={route.title ?? (route.space ? route.space : "Notes")}
              notes={s.notes}
              onLayoutChange={(layout) => s.setRoute({ ...route, layout })}
              onSpaceChange={(space) =>
                s.setRoute({ ...route, space: space === "all" ? undefined : space })
              }
              onQueryChange={(query) => s.setRoute({ ...route, query })}
              onMoveStatus={(id, status) =>
                s.setNotes((p) =>
                  p.map((n) => (n.id === id ? { ...n, status, updated: "Just now" } : n)),
                )
              }
              onOpenNote={(noteId) => s.go({ page: "editor", noteId })}
              onNewNote={(sp) =>
                s.createNote((sp as FullNote["space"] | undefined) ?? "Autumn Release")
              }
            />
          ) : s.route.page === "editor" ? (
            <EditorScreen
              note={currentNote}
              allNotes={s.notes}
              ledger={s.ledger}
              custom={s.custom}
              onCustomChange={(patch) => s.setCustom((p) => ({ ...p, ...patch }))}
              onBack={() => s.go(s.backRoute)}
              onOpenNote={(noteId) => s.go({ page: "editor", noteId })}
              onOpenFinances={() => s.go({ page: "finances" })}
              onUpdateNote={(id, patch) =>
                s.setNotes((p) => p.map((n) => (n.id === id ? { ...n, ...patch } : n)))
              }
              onDeleteNote={s.deleteNote}
              onStickToDesk={(n) => {
                s.setSlips((p) => [
                  {
                    id: `sl-${s.seq.current++}`,
                    text: n.title || "Untitled",
                    tone: n.tone,
                    linkedNoteId: n.id,
                  },
                  ...p,
                ]);
                toast.success("Stuck to Desk");
              }}
            />
          ) : s.route.page === "pad" ? (
            <LivePadScreen
              pile={s.pile}
              onCapture={s.handleCapture}
              onFileSheet={s.fileSheet}
              onTrashSheet={(sheet) => {
                s.setPile((p) => p.filter((x) => x.id !== sheet.id));
                s.setTrash((p) => [
                  {
                    id: sheet.id,
                    kind: "sheet",
                    title: sheet.text.slice(0, 60),
                    deletedAt: "Just now",
                  },
                  ...p,
                ]);
              }}
            />
          ) : s.route.page === "finances" ? (
            <LiveFinancesScreen
              entries={s.ledger}
              initialFilter={s.route.filter}
              onAddEntry={s.addLedger}
              onAdvanceStatus={s.advanceLedger}
            />
          ) : s.route.page === "activity" ? (
            <LiveActivityScreen
              items={s.activity}
              initialActor={s.route.actor}
              onReview={(id) =>
                s.setActivity((p) => p.map((a) => (a.id === id ? { ...a, reviewed: true } : a)))
              }
              onReviewAll={() => s.setActivity((p) => p.map((a) => ({ ...a, reviewed: true })))}
              onUndo={(id) =>
                s.setActivity((p) =>
                  p.map((a) => (a.id === id ? { ...a, reviewed: true, reverted: true } : a)),
                )
              }
            />
          ) : s.route.page === "trash" ? (
            <LiveTrashScreen
              items={s.trash}
              onRestore={s.restoreTrash}
              onEmpty={() => s.setTrash([])}
            />
          ) : (
            <CustomizeScreen
              custom={s.custom}
              onChange={(patch) => s.setCustom((p) => ({ ...p, ...patch }))}
            />
          )}
        </Workspace>
      </div>
      <QuickPadDrawer
        open={s.quickPadOpen}
        onOpenChange={s.setQuickPadOpen}
        onTearOff={s.handleCapture}
      />
    </div>
  );
}
