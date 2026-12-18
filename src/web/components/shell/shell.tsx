import { lazy, type ReactNode, Suspense, useState } from "react";

import { Editor } from "@/web/components/editor/editor";
import { HomePage } from "@/web/components/home/home-page";
import { NotesPage } from "@/web/components/notes/notes-page";
import { NoteLoading, PageLoading } from "@/web/components/shell/loading";
import { LoadingBadge, LoadingBar, useLoadingPhase } from "@/web/components/shell/loading-bar";
import { Workspace } from "@/web/components/shell/workspace-rail";
import { AppRail } from "@/web/components/workspace/app-rail";
import { useAddress } from "@/web/hooks/address.hook";
import { useBackgroundSync } from "@/web/hooks/background-sync.hook";
import { useEditor } from "@/web/hooks/editor.hook";
import { usePage, useRouterState } from "@/web/hooks/route.hook";
import { useShortcuts } from "@/web/hooks/shortcuts.hook";
import { cn } from "@/web/lib/utils";

// Most visits never open Settings, Agents, Shared or Trash: chunks of their own, loaded when opened,
// wherever the bundler splits (Bun.build with `splitting`). Bun.serve's HTML import doesn't split
// yet, so the server still sends them in the one chunk (docs/architecture.md, "State in the PWA").
const Settings = lazy(() =>
  import("@/web/components/settings/settings").then((m) => ({ default: m.Settings })),
);
const AgentsPage = lazy(() =>
  import("@/web/components/agents/agents-page").then((m) => ({ default: m.AgentsPage })),
);
const SharesPage = lazy(() =>
  import("@/web/components/share/shares-page").then((m) => ({ default: m.SharesPage })),
);
const TrashPage = lazy(() =>
  import("@/web/components/trash/trash-page").then((m) => ({ default: m.TrashPage })),
);

/**
 * A screen that is busy: a note is being fetched, and what is on screen (the list, or another
 * note) stays, dimmed, under the same bar and badge as notes awaiting a new answer, until the
 * note arrives. The wrapper is always there for these two screens, so swapping one for the other
 * moves nothing.
 */
function BusyScreen({ busy, children }: { busy: boolean; children: ReactNode }) {
  const phase = useLoadingPhase(busy);
  return (
    <div
      data-slot="pad-busy"
      aria-busy={busy}
      className="relative flex h-full min-h-0 min-w-0 flex-1"
    >
      <LoadingBar phase={phase} className="top-0 z-20" />
      <LoadingBadge phase={phase} className="top-3 z-20" />
      <div
        className={cn(
          "flex h-full min-h-0 min-w-0 flex-1 transition-opacity",
          busy && "opacity-75",
        )}
      >
        {children}
      </div>
    </div>
  );
}

/**
 * What the notes page shows. A note being fetched keeps the screen that is up, busy, if there is
 * one that is a note's or the list's; with none (the page opened at the note's address, or from
 * another screen), the note's own frame stands in for it.
 */
function Notes() {
  const { open } = useEditor();
  const { opening } = useRouterState();
  const waiting = opening !== null;
  // The screen shown when nothing was being fetched, last: the one to keep while a note is.
  const [kept, setKept] = useState<"list" | "note" | null>(null);
  const settled = open ? "note" : "list";
  if (!waiting && kept !== settled) setKept(settled);
  const screen = waiting ? (open ? "note" : kept) : settled;
  if (screen === null) return <NoteLoading />;
  return <BusyScreen busy={waiting}>{screen === "note" ? <Editor /> : <NotesPage />}</BusyScreen>;
}

/**
 * The page's frame: the workspace rail beside one page, which is Agents, Shared, Trash, Settings, the open
 * note, or the notes. A note takes the whole canvas, as any page does; the rail is how to move.
 */
export function Shell() {
  useShortcuts();
  useBackgroundSync();
  useAddress();
  const page = usePage();
  return (
    // One row, the screen's height: what is taller scrolls inside its own area, never the page,
    // so there is one scrollbar.
    <div className="h-dvh pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)]">
      <Workspace>
        <AppRail />
        {page === "home" ? (
          <HomePage />
        ) : page === "agents" ? (
          <Suspense fallback={<PageLoading />}>
            <AgentsPage />
          </Suspense>
        ) : page === "shared" ? (
          <Suspense fallback={<PageLoading />}>
            <SharesPage />
          </Suspense>
        ) : page === "trash" ? (
          <Suspense fallback={<PageLoading />}>
            <TrashPage />
          </Suspense>
        ) : page === "settings" ? (
          <Suspense fallback={<PageLoading />}>
            <Settings />
          </Suspense>
        ) : (
          <Notes />
        )}
      </Workspace>
    </div>
  );
}
