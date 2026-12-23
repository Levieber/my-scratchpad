import {
  BookOpenIcon,
  BotIcon,
  BracesIcon,
  ChevronRightIcon,
  DownloadIcon,
  HomeIcon,
  Link2Icon,
  PlusIcon,
  SettingsIcon,
  Trash2Icon,
  UserCogIcon,
} from "lucide-react";
import { useState } from "react";

import { isAccountPage, PAGES } from "@/shared/pages";
import { useAccountNavGroups } from "@/web/components/account/account-nav";
import { SearchBox } from "@/web/components/notes/search-box";
import { Button } from "@/web/components/shell/button";
import { DisclosureButton } from "@/web/components/shell/disclosure-button";
import { Hint } from "@/web/components/shell/hint";
import { RailBranch } from "@/web/components/shell/rail-branch";
import { RailGroup } from "@/web/components/shell/rail-group";
import { RailButton, RailItem } from "@/web/components/shell/rail-item";
import { useWorkspace, WorkspaceRail } from "@/web/components/shell/workspace-rail";
import { RailPages } from "@/web/components/workspace/rail-pages";
import { RailStatus } from "@/web/components/workspace/rail-status";
import { RailViews } from "@/web/components/workspace/rail-views";
import { TemplateMenu } from "@/web/components/workspace/template-menu";
import { useUnreviewedCount } from "@/web/hooks/agents.hook";
import { useOnline } from "@/web/hooks/online.hook";
import { go, openDoc, usePage } from "@/web/hooks/route.hook";
import { useSearch } from "@/web/hooks/search.hook";
import { useShareCount } from "@/web/hooks/shares.hook";
import { startNote } from "@/web/hooks/show-notes.hook";
import { useExport, useImportLimits } from "@/web/hooks/transfer.hook";
import { useTrashCount } from "@/web/hooks/trash.hook";
import { ariaKeysOf } from "@/web/lib/keys";
import { t } from "@/web/lib/lang";
import { cn } from "@/web/lib/utils";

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

/** Agents, Shared, Trash, Account & access (with submenu), Settings, Docs, a search's Export, and API. */
function Utilities() {
  const page = usePage();
  const online = useOnline();
  const { asked } = useSearch();
  const { exporting, exportNotes } = useExport();
  const canExport = useImportLimits() !== null;
  const unreviewed = useUnreviewedCount();
  const shareCount = useShareCount();
  const trashCount = useTrashCount();
  const accountGroups = useAccountNavGroups();
  const inAccount = isAccountPage(page);
  const [accountOpen, setAccountOpen] = useState(false);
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
      <RailItem
        href={PAGES.account}
        icon={<UserCogIcon />}
        current={inAccount}
        className="pr-7"
        after={
          <DisclosureButton
            size="icon-xs"
            className="flex-none text-muted-foreground"
            aria-expanded={accountOpen}
            label={t.accountNav.toggleMenu(accountOpen)}
            onClick={() => setAccountOpen((open) => !open)}
          >
            <ChevronRightIcon className={cn("transition-transform", accountOpen && "rotate-90")} />
          </DisclosureButton>
        }
        onNavigate={() => go("account")}
      >
        {t.accountNav.title}
      </RailItem>
      {accountOpen && (
        <RailBranch>
          {accountGroups.flatMap((group) =>
            group.items.map((item) => (
              <RailItem
                key={item.page}
                href={PAGES[item.page]}
                icon={item.icon}
                current={page === item.page}
                onNavigate={() => go(item.page)}
              >
                {item.label}
              </RailItem>
            )),
          )}
        </RailBranch>
      )}
      <RailItem
        href={PAGES.settings}
        icon={<SettingsIcon />}
        current={page === "settings"}
        onNavigate={() => go("settings")}
      >
        {t.settings.title}
      </RailItem>
      <RailItem
        href={PAGES.docs}
        icon={<BookOpenIcon />}
        current={page === "docs"}
        onNavigate={() => openDoc(null)}
      >
        {t.docs.title}
      </RailItem>
      {canExport && asked.trim() && (
        // What the search lists, as a file. Everything, without a search, is in Data & backups.
        <RailButton
          icon={<DownloadIcon />}
          disabled={!online || exporting}
          onClick={() => exportNotes(asked, true)}
        >
          {t.settings.exportThese}
        </RailButton>
      )}
      <RailItem href="/openapi.json" target="_blank" icon={<BracesIcon />}>
        API
      </RailItem>
    </>
  );
}
