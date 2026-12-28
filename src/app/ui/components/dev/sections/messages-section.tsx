import { DatabaseIcon } from "lucide-react";
import { useState } from "react";

import { ShowcaseCard, StateRow } from "@/app/ui/components/dev/workbench-frame";
import { Row } from "@/shared/ui/components/content/row";
import { Button, LinkButton } from "@/shared/ui/components/controls/button";
import { PageSection } from "@/shared/ui/components/frame/page";
import { ActionStatus } from "@/shared/ui/components/messages/action-status";
import { Busy } from "@/shared/ui/components/messages/busy";
import { LoadingBadge, LoadingBar } from "@/shared/ui/components/messages/loading-bar";
import { WarningCard } from "@/shared/ui/components/messages/warning-card";
import { uncaught } from "@/shared/ui/helpers/uncaught";
import { useStore } from "@/shared/ui/hooks/store.hook";

/** What tells a person to wait, or that something went wrong beyond one control or one list. */
export function MessagesSection() {
  const [busy, setBusy] = useState(true);
  const noticed = useStore(uncaught);

  return (
    <PageSection
      id="messages"
      title="Waiting & trouble"
      description="Content that waits for a newer answer, warnings that stay, and the screens shown when a page can't be."
    >
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ShowcaseCard title="Busy" note="keeps what is on screen while a newer answer comes">
          <Busy busy={busy} className="h-32 flex-none rounded-lg border border-border">
            <div className="flex min-w-0 flex-1 flex-col gap-1 p-2">
              {["Morning checklist", "Design tokens", "Packing list"].map((title) => (
                <Row key={title} className="truncate px-2.5 py-1.5">
                  {title}
                </Row>
              ))}
            </div>
          </Busy>
          <Button variant="outline" className="self-start" onClick={() => setBusy(!busy)}>
            {busy ? "Answer" : "Wait again"}
          </Button>
        </ShowcaseCard>

        <ShowcaseCard title="LoadingBar & LoadingBadge" note="the parts Busy is made of">
          <StateRow label="Bar, along the top of its box">
            <div className="relative h-10 w-full rounded-lg border border-border">
              <LoadingBar phase="loading" className="top-0" />
            </div>
          </StateRow>
          <StateRow label="Badge, over what is dimmed">
            <div className="relative h-14 w-full rounded-lg border border-border">
              <LoadingBadge phase="loading" className="top-3" />
            </div>
          </StateRow>
        </ShowcaseCard>

        <ShowcaseCard title="WarningCard & UncaughtNotice" note="read out when they appear">
          <WarningCard
            slot="pad-demo-warning"
            icon={DatabaseIcon}
            title="The last backup is 9 days old"
            body="Your notes are safe on the server. Check where backups are kept."
            action={<Button variant="outline">See backups</Button>}
          />
          <StateRow label="An error nothing caught, over the bottom of the page">
            <Button variant="outline" onClick={() => uncaught.set(!noticed)}>
              {noticed ? "Hide the notice" : "Show the notice"}
            </Button>
          </StateRow>
        </ShowcaseCard>

        <ShowcaseCard title="StatusScreen" note="fills the window, so each opens alone">
          <StateRow label="Go back in the browser to return here">
            <LinkButton href="/_dev/components?screen=crash" variant="outline">
              CrashScreen
            </LinkButton>
            <LinkButton href="/_dev/components?screen=not-found" variant="outline">
              NotFoundScreen
            </LinkButton>
          </StateRow>
          <StateRow label="ActionStatus">
            <p className="text-caption text-muted-foreground">
              Nothing to see: it tells a screen reader that an action is working, as the pending
              buttons under Actions are.
            </p>
            <ActionStatus />
          </StateRow>
        </ShowcaseCard>
      </div>
    </PageSection>
  );
}
