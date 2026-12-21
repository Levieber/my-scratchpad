import {
  BotIcon,
  BracesIcon,
  DownloadIcon,
  HomeIcon,
  Link2Icon,
  PlusIcon,
  SettingsIcon,
  Trash2Icon,
  UsersIcon,
} from "lucide-react";

import { PAGES } from "@/shared/pages";
import { SearchBox } from "@/web/components/notes/search-box";
import { Button } from "@/web/components/shell/button";
import { Hint } from "@/web/components/shell/hint";
import { RailGroup } from "@/web/components/shell/rail-group";
import { RailButton, RailItem } from "@/web/components/shell/rail-item";
import { useWorkspace, WorkspaceRail } from "@/web/components/shell/workspace-rail";
import { RailPages } from "@/web/components/workspace/rail-pages";
import { RailStatus } from "@/web/components/workspace/rail-status";
import { RailViews } from "@/web/components/workspace/rail-views";
import { TemplateMenu } from "@/web/components/workspace/template-menu";
import { useUnreviewedCount } from "@/web/hooks/agents.hook";
import { useOnline } from "@/web/hooks/online.hook";
import { go, usePage } from "@/web/hooks/route.hook";
import { useSearch } from "@/web/hooks/search.hook";
import { useSessionUser } from "@/web/hooks/session-user.hook";
import { useShareCount } from "@/web/hooks/shares.hook";
import { startNote } from "@/web/hooks/show-notes.hook";
import { useExport, useImportLimits } from "@/web/hooks/transfer.hook";
import { useTrashCount } from "@/web/hooks/trash.hook";
import { ariaKeysOf } from "@/web/lib/keys";
import { t } from "@/web/lib/lang";

/**
 * The app's workspace rail: New and the search at the top, the views and the pages, the links
 * out, then the connection and the theme. On a phone, a drawer: the page keeps a search too
 * (notes-toolbar.tsx), beside the results it lists. Hidden on a wide screen, only the page's.
 */
export function AppRail() {
  const page = usePage();
  const { railBeside, inDrawer, closeDrawer } = useWorkspace();
  return (
    <WorkspaceRail
      header={
        <>
          <div className="flex items-center gap-1">
            <span className="min-w-0 flex-1 truncate pl-1 text-title font-bold">Scratchpad</span>
            <div className="flex shrink-0 items-center">
              <Hint label={t.shell.newNote} keys="Ctrl+Alt+N">
                <Button
                  className="rounded-r-none px-2"
                  aria-keyshortcuts={ariaKeysOf("Ctrl+Alt+N")}
                  onClick={() => {
                    closeDrawer();
                    startNote();
                  }}
                >
                  <PlusIcon />
                  {t.common.new}
                </Button>
              </Hint>
              <TemplateMenu onPick={closeDrawer} />
            </div>
          </div>
          {/* Hidden, the rail can't be searched: the page's toolbar then holds the search. In
              the drawer, Enter closes it onto the results. */}
          {(railBeside || inDrawer) && <SearchBox onEnter={inDrawer ? closeDrawer : undefined} />}
        </>
      }
      lead={
        <RailGroup>
          <RailItem
            href={PAGES.home}
            icon={<HomeIcon />}
            current={page === "home"}
            onNavigate={() => go("home")}
          >
            {t.shell.home}
          </RailItem>
        </RailGroup>
      }
      utilities={<Utilities />}
      footer={<RailStatus />}
    >
      <RailViews />
      <RailPages />
    </WorkspaceRail>
  );
}

/** Agents, Shared, Trash, Settings, the notes as a file, and the API's description. */
function Utilities() {
  const page = usePage();
  const online = useOnline();
  const { asked } = useSearch();
  const { exporting, exportNotes } = useExport();
  const canExport = useImportLimits() !== null;
  const unreviewed = useUnreviewedCount();
  const shareCount = useShareCount();
  const trashCount = useTrashCount();
  const { canReadUsers, canManageInvites } = useSessionUser();
  return (
    <>
      <RailItem
        href={PAGES.agents}
        icon={<BotIcon />}
        count={unreviewed}
        current={page === "agents"}
        onNavigate={() => go("agents")}
      >
        {t.shell.agents}
      </RailItem>
      <RailItem
        href={PAGES.shared}
        icon={<Link2Icon />}
        count={shareCount}
        current={page === "shared"}
        onNavigate={() => go("shared")}
      >
        {t.shell.shared}
      </RailItem>
      <RailItem
        href={PAGES.trash}
        icon={<Trash2Icon />}
        count={trashCount}
        current={page === "trash"}
        onNavigate={() => go("trash")}
      >
        {t.shell.trash}
      </RailItem>
      {(canReadUsers || canManageInvites) && (
        <RailItem
          href={PAGES.users}
          icon={<UsersIcon />}
          current={page === "users"}
          onNavigate={() => go("users")}
        >
          {t.users.title}
        </RailItem>
      )}
      <RailItem
        href={PAGES.settings}
        icon={<SettingsIcon />}
        current={page === "settings"}
        onNavigate={() => go("settings")}
      >
        {t.settings.title}
      </RailItem>
      {canExport && (
        // What the list shows, as a file: the search in force, or everything without one.
        <RailButton
          icon={<DownloadIcon />}
          disabled={!online || exporting}
          onClick={() => exportNotes(asked, true)}
        >
          {asked.trim() ? t.settings.exportThese : t.settings.exportAll}
        </RailButton>
      )}
      <RailItem href="/openapi.json" target="_blank" icon={<BracesIcon />}>
        API
      </RailItem>
    </>
  );
}
