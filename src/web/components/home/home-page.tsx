import { PlusIcon, SearchIcon } from "lucide-react";

import { GetStarted } from "@/web/components/home/get-started";
import { RecentSection } from "@/web/components/home/recent-section";
import { SpacesSection } from "@/web/components/home/spaces-section";
import { ViewsSection } from "@/web/components/home/views-section";
import { Button } from "@/web/components/shell/button";
import { Kbd } from "@/web/components/shell/hint";
import { Page, PageHeader } from "@/web/components/shell/page";
import type { PageAction } from "@/web/components/shell/page-actions";
import { RailToggle, useWorkspace } from "@/web/components/shell/workspace-rail";
import { openSearch, startNote } from "@/web/hooks/show-notes.hook";
import { ariaKeysOf, shortcutText } from "@/web/lib/keys";
import { t } from "@/web/lib/lang";

/**
 * The Home front-door page (`/`): full-canvas overview of Spaces (`kind:space`), saved Views and
 * Recent notes, with a top quick-search bar that focuses or opens search.
 */
export function HomePage() {
  const { railBeside } = useWorkspace();
  // One primary action per screen: the rail holds New while it sits beside the page.
  const actions: PageAction[] = railBeside
    ? []
    : [
        {
          value: "new",
          label: t.common.new,
          icon: <PlusIcon />,
          primary: true,
          keys: "Ctrl+Alt+N",
        },
      ];
  return (
    <Page
      width="wide"
      header={
        <PageHeader
          title={t.shell.home}
          leading={<RailToggle />}
          actions={actions}
          onAction={(action) => {
            if (action === "new") startNote();
          }}
        />
      }
      keepPlace="home"
    >
      <Button
        variant="outline"
        className="h-10 w-full justify-start gap-2 bg-card px-3 font-normal text-muted-foreground hover:bg-card dark:bg-card dark:hover:bg-card"
        aria-keyshortcuts={ariaKeysOf("Mod+K")}
        onClick={openSearch}
      >
        <SearchIcon className="flex-none" />
        <span className="min-w-0 flex-1 truncate text-left">{t.home.searchPrompt}</span>
        <Kbd aria-hidden="true" className="flex-none max-wide:hidden">
          {shortcutText("Mod+K")}
        </Kbd>
      </Button>
      <GetStarted />
      <SpacesSection />
      <ViewsSection />
      <RecentSection />
    </Page>
  );
}
