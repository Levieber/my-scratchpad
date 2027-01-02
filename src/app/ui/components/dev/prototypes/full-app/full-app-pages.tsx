import { toast } from "sonner";

import { CustomizeScreen } from "./customize-screen";
import { DeskScreen } from "./desk-screen";
import { EditorScreen } from "./editor-screen";
import { LivePadScreen } from "./live-pad-screen";
import { LiveActivityScreen, LiveSharedScreen, LiveTrashScreen } from "./live-pages";
import type { FullNote } from "./state";
import type { useFullAppState } from "./use-full-app";
import { ViewsScreen } from "./views-screen";

export function FullAppActivePage({
  s,
  unreviewed,
  currentNote,
}: {
  s: ReturnType<typeof useFullAppState>;
  unreviewed: number;
  currentNote: FullNote | null;
}) {
  const { route } = s;
  if (route.page === "desk") {
    return (
      <DeskScreen
        workspaceId={s.workspaceId}
        custom={s.custom}
        notes={s.notes}
        slips={s.slips}
        ledger={s.ledger}
        unreviewed={unreviewed}
        onNavigate={s.go}
        onOpenNote={(id) => s.openNote(id, false)}
        onOpenCommand={() => s.setCommandOpen(true)}
        onMarkReviewed={() => s.setActivity((p) => p.map((a) => ({ ...a, reviewed: true })))}
        onAddSlip={(text) =>
          s.setSlips((p) => [{ id: `sl-${s.seq.current++}`, text, tone: "amber" }, ...p])
        }
        onPeelSlip={(id) => s.setSlips((p) => p.filter((x) => x.id !== id))}
        onQuickCapture={s.quickDeskCapture}
        onOpenQuickJot={() => s.setQuickJotOpen(true)}
      />
    );
  }
  if (route.page === "views") {
    return (
      <ViewsScreen
        layout={route.layout}
        spaceFilter={route.space ?? "all"}
        query={route.query ?? ""}
        title={route.title ?? (route.space ? route.space : "Notes")}
        notes={s.notes}
        ledger={s.ledger}
        onLayoutChange={(layout) => s.setRoute({ ...route, layout })}
        onSpaceChange={(space) =>
          s.setRoute({
            ...route,
            space: space === "all" ? undefined : space,
            layout:
              space === "Money"
                ? "dashboard"
                : route.layout === "dashboard"
                  ? "pages"
                  : route.layout,
          })
        }
        onQueryChange={(query) => s.setRoute({ ...route, query })}
        onMoveStatus={(id, status) => s.updateNote(id, { status, updated: "Just now" })}
        onOpenNote={(noteId) => s.openNote(noteId, false)}
        onAddLedger={s.addLedger}
        onAdvanceLedger={s.advanceLedger}
      />
    );
  }
  if (route.page === "editor" && currentNote) {
    return (
      <EditorScreen
        key={currentNote.id}
        note={currentNote}
        allNotes={s.allNotes}
        ledger={s.ledger}
        isShared={s.sharedIds.includes(currentNote.id)}
        onBack={() => s.go(s.backRoute)}
        onOpenNote={s.openNote}
        onOpenNotebook={(space) =>
          s.go({
            page: "views",
            layout: space === "Money" ? "dashboard" : "pages",
            space,
            title: space,
          })
        }
        onUpdateNote={s.updateNote}
        onSaveTemp={s.saveTempNote}
        onDiscardTemp={s.discardTempNote}
        onDeleteNote={s.deleteNote}
        onToggleShare={s.toggleShare}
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
    );
  }
  if (route.page === "jot") {
    return (
      <LivePadScreen
        pile={s.pile}
        onCapture={s.handleCapture}
        onFileSheet={s.fileSheet}
        onTrashSheet={s.trashSheet}
      />
    );
  }
  if (route.page === "activity") {
    return (
      <LiveActivityScreen
        items={s.activity}
        initialActor={route.actor}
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
    );
  }
  if (route.page === "shared") {
    return (
      <LiveSharedScreen
        notes={s.notes}
        sharedIds={s.sharedIds}
        onOpenNote={(id) => s.openNote(id, false)}
        onRevoke={s.toggleShare}
      />
    );
  }
  if (route.page === "trash") {
    return (
      <LiveTrashScreen items={s.trash} onRestore={s.restoreTrash} onEmpty={() => s.setTrash([])} />
    );
  }
  return (
    <CustomizeScreen
      custom={s.custom}
      onChange={(patch) => s.setCustom((p) => ({ ...p, ...patch }))}
    />
  );
}
