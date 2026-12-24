import { PlusIcon, SearchIcon } from "lucide-react";

import { GetStarted } from "@/app/ui/components/home/get-started";
import { RecentSection } from "@/app/ui/components/home/recent-section";
import { SpacesSection } from "@/app/ui/components/home/spaces-section";
import { ViewsSection } from "@/app/ui/components/home/views-section";
import { openSearch, startNote } from "@/modules/notes/ui/hooks/show-notes.hook";
import { Button } from "@/shared/ui/components/controls/button";
import { Page, PageHeader } from "@/shared/ui/components/frame/page";
import type { PageAction } from "@/shared/ui/components/frame/page-actions";
import { RailToggle, useWorkspace } from "@/shared/ui/components/frame/workspace-rail";
import { Kbd } from "@/shared/ui/components/overlays/hint";
import { ariaKeysOf, shortcutText } from "@/shared/ui/helpers/keys";
import { t } from "@/shared/ui/helpers/lang";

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
