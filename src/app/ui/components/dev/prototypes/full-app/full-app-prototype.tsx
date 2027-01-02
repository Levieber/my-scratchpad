import { Workspace } from "@/shared/ui/components/frame/workspace-rail";

import { FullAppRail } from "./app-rail";
import { CommandPalette } from "./command-palette";
import { FullAppActivePage } from "./full-app-pages";
import { MobileBottomBar } from "./mobile-bottom-bar";
import { OpenTabsBar } from "./open-tabs-bar";
import { QuickPadDrawer } from "./quick-pad-drawer";
import type { FullNote } from "./state";
import { NOTE_TEMPLATES } from "./state";
import { useFullAppState } from "./use-full-app";

/** Realistic full-app prototype: desktop + mobile shell, open tabs, command palette, notebooks, quick jot, temp notes. */
export function FullAppPrototype() {
  const s = useFullAppState();
  const { route } = s;
  const unreviewed = s.activity.filter((a) => a.actorKind === "agent" && !a.reviewed).length;
  const activeNoteId = route.page === "editor" ? route.noteId : null;
  const currentNote = activeNoteId ? (s.allNotes.find((n) => n.id === activeNoteId) ?? null) : null;

  const newFromTemplate = (tplId: string) => {
    const tpl = NOTE_TEMPLATES.find((t) => t.id === tplId);
    if (tpl) s.createTempNote(tpl.space as FullNote["space"], tpl.title, tpl.body);
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <Workspace>
        <FullAppRail
          workspaceId={s.workspaceId}
          route={s.route}
          notes={s.notes}
          ledgerCount={s.ledger.length}
          pileCount={s.pile.length}
          unreviewedCount={unreviewed}
          sharedCount={s.sharedIds.length}
          trashCount={s.trash.length}
          onWorkspaceChange={s.setWorkspaceId}
          onNavigate={s.go}
          onOpenCommand={() => s.setCommandOpen(true)}
        />
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <OpenTabsBar
            tabs={s.tabs}
            notes={s.allNotes}
            activeNoteId={activeNoteId}
            onSelectTab={(id) => s.go({ page: "editor", noteId: id })}
            onPromoteTab={s.promoteTab}
            onCloseTab={s.closeTab}
            onCloseOthers={s.closeOtherTabs}
            onCloseAll={s.closeAllTabs}
            onNewTempNote={() => s.createTempNote()}
            onNewFromTemplate={newFromTemplate}
            onOpenQuickJot={() => s.setQuickJotOpen(true)}
          />
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <FullAppActivePage s={s} unreviewed={unreviewed} currentNote={currentNote} />
          </div>
          <MobileBottomBar
            route={s.route}
            tabs={s.tabs}
            notes={s.allNotes}
            activeNoteId={activeNoteId}
            pileCount={s.pile.length}
            onNavigate={s.go}
            onSelectTab={(id) => s.go({ page: "editor", noteId: id })}
            onCloseTab={s.closeTab}
            onCloseAll={s.closeAllTabs}
            onNewTempNote={() => s.createTempNote()}
            onNewFromTemplate={newFromTemplate}
            onOpenCommand={() => s.setCommandOpen(true)}
          />
        </div>
        <CommandPalette
          open={s.commandOpen}
          onOpenChange={s.setCommandOpen}
          workspaceId={s.workspaceId}
          notes={s.allNotes}
          tabs={s.tabs}
          activeNote={currentNote}
          onNavigate={s.go}
          onOpenNote={s.openNote}
          onNewTempNote={() => s.createTempNote()}
          onSaveTempNote={s.saveTempNote}
          onDiscardTempNote={s.discardTempNote}
          onOpenQuickJot={() => s.setQuickJotOpen(true)}
          onToggleShare={s.toggleShare}
        />
      </Workspace>
      <QuickPadDrawer
        open={s.quickJotOpen}
        onOpenChange={s.setQuickJotOpen}
        onTearOff={s.handleCapture}
      />
    </div>
  );
}
