import { type ComponentType, useEffect, useState } from "react";

import { HomePage } from "@/app/ui/components/home/home-page";
import { AppRail } from "@/app/ui/components/rail/app-rail";
import { useAddress } from "@/app/ui/hooks/address.hook";
import { usePage, useRouterValue } from "@/app/ui/hooks/route.hook";
import { useShortcuts } from "@/app/ui/hooks/shortcuts.hook";
import { Editor } from "@/modules/editor/ui/components/editor";
import { useEditor } from "@/modules/editor/ui/hooks/editor.hook";
import { NotesPage } from "@/modules/notes/ui/components/notes-page";
import { useBackgroundSync } from "@/modules/offline/ui/hooks/background-sync.hook";
import { isAccountPage } from "@/shared/domain/pages";
import { Workspace } from "@/shared/ui/components/frame/workspace-rail";
import { Busy } from "@/shared/ui/components/messages/busy";
import { NoteLoading, PageLoading } from "@/shared/ui/components/messages/loading";

/**
 * A page whose code loads when it is first opened, shown as soon as that arrives. Not `lazy`: React
 * keeps a `Suspense` fallback up for 300 ms, however fast the code comes.
 */
function onDemand<Props extends object>(load: () => Promise<ComponentType<Props>>) {
  let loaded: ComponentType<Props> | null = null;
  return function OnDemand(props: Props) {
    const [View, setView] = useState(() => loaded);
    const [failure, setFailure] = useState<{ error: unknown } | null>(null);
    useEffect(() => {
      if (View) return;
      void load().then(
        (view) => {
          loaded = view;
          setView(() => view);
        },
        (error: unknown) => setFailure({ error }),
      );
    }, [View]);
    // For the crash screen, as an error of the page's own.
    if (failure) throw failure.error;
    return View ? <View {...props} /> : <PageLoading />;
  };
}

// Most visits never open Settings, Agents, Shared, Trash or Docs: chunks of their own, loaded when opened,
// wherever the bundler splits (Bun.build with `splitting`). Bun.serve's HTML import doesn't split
// yet, so the server still sends them in the one chunk (docs/architecture.md, "State in the PWA").
const Settings = onDemand(
  async () => (await import("@/app/ui/components/settings/settings")).Settings,
);
const AgentsPage = onDemand(
  async () => (await import("@/modules/activity/ui/components/agents-page")).AgentsPage,
);
const SharesPage = onDemand(
  async () => (await import("@/modules/sharing/ui/components/shares-page")).SharesPage,
);
const TrashPage = onDemand(
  async () => (await import("@/modules/notes/ui/components/trash-page")).TrashPage,
);
const DocsPage = onDemand(
  async () => (await import("@/modules/docs/ui/components/docs-page")).DocsPage,
);
const AccountPageView = onDemand(
  async () => (await import("@/modules/access/ui/components/account-page")).AccountPageView,
);

/**
 * What the notes page shows. A note being fetched keeps the screen that is up, busy, if there is
 * one that is a note's or the list's; with none (the page opened at the note's address, or from
 * another screen), the note's own frame stands in for it.
 */
function Notes() {
  const { open } = useEditor();
  const opening = useRouterValue((s) => s.opening);
  const waiting = opening !== null;
  // The screen shown when nothing was being fetched, last: the one to keep while a note is.
  const [kept, setKept] = useState<"list" | "note" | null>(null);
  const settled = open ? "note" : "list";
  if (!waiting && kept !== settled) setKept(settled);
  const screen = waiting ? (open ? "note" : kept) : settled;
  if (screen === null) return <NoteLoading />;
  return <Busy busy={waiting}>{screen === "note" ? <Editor /> : <NotesPage />}</Busy>;
}

/** Keeps the browser address in sync without re-rendering the workspace tree on every change. */
function AddressSync() {
  useAddress();
  return null;
}

/**
 * The page's frame: the workspace rail beside one page, which is Agents, Shared, Trash, Settings, Docs, the open
 * note, or the notes. A note takes the whole canvas, as any page does; the rail is how to move.
 */
export function Shell() {
  useShortcuts();
  useBackgroundSync();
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
          <AgentsPage />
        ) : page === "shared" ? (
          <SharesPage />
        ) : page === "trash" ? (
          <TrashPage />
        ) : page === "docs" ? (
          <DocsPage />
        ) : isAccountPage(page) ? (
          <AccountPageView active={page} />
        ) : page === "settings" ? (
          <Settings />
        ) : (
          <Notes />
        )}
      </Workspace>
      {/* Last, so that its effects run after the page's: a page reads the address as it was opened. */}
      <AddressSync />
    </div>
  );
}
