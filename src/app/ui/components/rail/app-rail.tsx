import {
  BookOpenIcon,
  BotIcon,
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

import { RailPages } from "@/app/ui/components/rail/rail-pages";
import { RailStatus } from "@/app/ui/components/rail/rail-status";
import { RailViews } from "@/app/ui/components/rail/rail-views";
import { TemplateMenu } from "@/app/ui/components/rail/template-menu";
import { go, openDoc, usePage } from "@/app/ui/hooks/route.hook";
import { useAccountNavGroups } from "@/modules/access/ui/components/account-nav";
import { useUnreviewedCount } from "@/modules/activity/ui/hooks/agents.hook";
import { useExport, useImportLimits } from "@/modules/data/ui/hooks/transfer.hook";
import { startNote } from "@/modules/notes/ui/hooks/show-notes.hook";
import { useTrashCount } from "@/modules/notes/ui/hooks/trash.hook";
import { useOnline } from "@/modules/offline/ui/hooks/online.hook";
import { SearchBox } from "@/modules/search/ui/components/search-box";
import { useSearchValue } from "@/modules/search/ui/hooks/search.hook";
import { useShareCount } from "@/modules/sharing/ui/hooks/shares.hook";
import { isAccountPage, PAGES } from "@/shared/domain/pages";
import { Button } from "@/shared/ui/components/controls/button";
import { DisclosureButton } from "@/shared/ui/components/controls/disclosure-button";
import { RailBranch } from "@/shared/ui/components/frame/rail-branch";
import { RailGroup } from "@/shared/ui/components/frame/rail-group";
import { RailButton, RailItem } from "@/shared/ui/components/frame/rail-item";
import { useWorkspace, WorkspaceRail } from "@/shared/ui/components/frame/workspace-rail";
import { Hint } from "@/shared/ui/components/overlays/hint";
import { ariaKeysOf } from "@/shared/ui/helpers/keys";
import { t } from "@/shared/ui/helpers/lang";
import { cn } from "@/shared/ui/helpers/utils";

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

/** Agents, Shared, Trash, Account & access (with submenu), Settings, Docs, and a search's Export. */
function Utilities() {
  const page = usePage();
  const online = useOnline();
  const asked = useSearchValue((s) => s.asked);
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
    </>
  );
}
