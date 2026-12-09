import { BracesIcon, DownloadIcon, PlusIcon, SettingsIcon } from "lucide-react";

import { PAGES } from "@/shared/pages";
import { SearchBox } from "@/web/components/notes/search-box";
import { Button } from "@/web/components/shell/button";
import { Hint } from "@/web/components/shell/hint";
import { RailButton, RailItem } from "@/web/components/shell/rail-item";
import { useWorkspace, WorkspaceRail } from "@/web/components/shell/workspace-rail";
import { RailPages } from "@/web/components/workspace/rail-pages";
import { RailStatus } from "@/web/components/workspace/rail-status";
import { RailViews } from "@/web/components/workspace/rail-views";
import { useOnline } from "@/web/hooks/online.hook";
import { go, usePage } from "@/web/hooks/route.hook";
import { useSearch } from "@/web/hooks/search.hook";
import { inApp, startNote } from "@/web/hooks/show-notes.hook";
import { useExport, useImportLimits } from "@/web/hooks/transfer.hook";
import { useWide } from "@/web/hooks/wide.hook";

/**
 * The app's workspace rail: New and the search at the top, the views and the pages, the links
 * out, then the connection and the theme. On a phone, a drawer: the search is then the page's
 * own (notes-toolbar.tsx), beside the results it lists, which the drawer would cover.
 */
export function AppRail() {
  const wide = useWide();
  const { closeDrawer } = useWorkspace();
  return (
    <WorkspaceRail
      header={
        <>
          <div className="flex items-center gap-2">
            <span className="min-w-0 flex-1 truncate pl-1 text-title font-bold">Scratchpad</span>
            <Hint label="New note" keys="Ctrl+Alt+N">
              <Button
                aria-keyshortcuts="Control+Alt+N"
                onClick={() => {
                  closeDrawer();
                  startNote();
                }}
              >
                <PlusIcon />
                New
              </Button>
            </Hint>
          </div>
          {wide && <SearchBox />}
        </>
      }
      utilities={<Utilities />}
      footer={<RailStatus />}
    >
      <RailViews />
      <RailPages />
    </WorkspaceRail>
  );
}

/** Settings, the notes as a file, and the API's description. */
function Utilities() {
  const page = usePage();
  const online = useOnline();
  const { asked } = useSearch();
  const { exporting, exportNotes } = useExport();
  const canExport = useImportLimits() !== null;
  return (
    <>
      <RailItem
        href={PAGES.settings}
        icon={<SettingsIcon />}
        current={page === "settings"}
        onClick={(e) => inApp(e, () => go("settings"))}
      >
        Settings
      </RailItem>
      {canExport && (
        // What the list shows, as a file: the search in force, or everything without one.
        <RailButton
          icon={<DownloadIcon />}
          disabled={!online || exporting}
          onClick={() => exportNotes(asked, true)}
        >
          {asked.trim() ? "Export these" : "Export all"}
        </RailButton>
      )}
      <RailItem href="/openapi.json" target="_blank" icon={<BracesIcon />}>
        API
      </RailItem>
    </>
  );
}
