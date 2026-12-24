import { lazy, Suspense, useState } from "react";

import { isAccountPage } from "@/shared/domain/pages";
import { Editor } from "@/web/components/editor/editor";
import { HomePage } from "@/web/components/home/home-page";
import { NotesPage } from "@/web/components/notes/notes-page";
import { Busy } from "@/web/components/shell/busy";
import { NoteLoading, PageLoading } from "@/web/components/shell/loading";
import { Workspace } from "@/web/components/shell/workspace-rail";
import { AppRail } from "@/web/components/workspace/app-rail";
import { useAddress } from "@/web/hooks/address.hook";
import { useBackgroundSync } from "@/web/hooks/background-sync.hook";
import { useEditor } from "@/web/hooks/editor.hook";
import { usePage, useRouterState } from "@/web/hooks/route.hook";
import { useShortcuts } from "@/web/hooks/shortcuts.hook";

// Most visits never open Settings, Agents, Shared, Trash or Docs: chunks of their own, loaded when opened,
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
const DocsPage = lazy(() =>
  import("@/web/components/docs/docs-page").then((m) => ({ default: m.DocsPage })),
);
const AccountPageView = lazy(() =>
  import("@/web/components/account/account-page").then((m) => ({ default: m.AccountPageView })),
);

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
  return <Busy busy={waiting}>{screen === "note" ? <Editor /> : <NotesPage />}</Busy>;
}

/**
 * The page's frame: the workspace rail beside one page, which is Agents, Shared, Trash, Settings, Docs, the open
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
        ) : page === "docs" ? (
          <Suspense fallback={<PageLoading />}>
            <DocsPage />
          </Suspense>
        ) : isAccountPage(page) ? (
          <Suspense fallback={<PageLoading />}>
            <AccountPageView active={page} />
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
