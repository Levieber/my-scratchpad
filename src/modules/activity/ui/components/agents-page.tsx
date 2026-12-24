import { WifiOffIcon } from "lucide-react";
import { useMemo, useState } from "react";

import { PageNav } from "@/app/ui/components/rail/page-nav";
import { keys } from "@/app/ui/helpers/queries";
import { useRefresh } from "@/app/ui/hooks/refresh.hook";
import type { ActivitySession } from "@/modules/activity/domain/activity";
import { AgentsToolbar } from "@/modules/activity/ui/components/agents-toolbar";
import { NeedsHand } from "@/modules/activity/ui/components/needs-hand";
import { SessionCard } from "@/modules/activity/ui/components/session-card";
import { type AgentFilter, keptSessions, unreviewed } from "@/modules/activity/ui/helpers/agents";
import { useAgentActivity } from "@/modules/activity/ui/hooks/agents.hook";
import { byAge } from "@/modules/notes/ui/helpers/listing";
import { useOnline } from "@/modules/offline/ui/hooks/online.hook";
import { ChipButton } from "@/shared/ui/components/content/chip";
import { Page, PageHeader, PageSection } from "@/shared/ui/components/frame/page";
import { ListMessage } from "@/shared/ui/components/messages/list-message";
import { Loading } from "@/shared/ui/components/messages/loading";
import { Notice } from "@/shared/ui/components/messages/notice";
import { t } from "@/shared/ui/helpers/lang";

const sectionTitle = (label: string, group: readonly ActivitySession[]) => {
  const left = group.filter((s) => unreviewed(s.entries).length > 0).length;
  return left ? t.agents.unreviewed(label, left) : label;
};

const EVERYTHING: AgentFilter = { agent: "", target: "", reviewed: false };

/** What agents changed, in sessions, the latest first: to look over, mark reviewed, or undo. */
export function AgentsPage() {
  const { entries, hasMore, loadMore } = useAgentActivity();
  const reload = useRefresh(keys.activity, keys.unreviewed);
  const online = useOnline();
  const [filter, setFilter] = useState(EVERYTHING);
  // By its changes: a session grows as its agent works, and stays open.
  const [opened, setOpened] = useState<ReadonlySet<number>>(new Set());
  const setOpen = (session: ActivitySession, open: boolean) => {
    const ids = session.entries.map((e) => e.id);
    setOpened((was) =>
      open ? new Set([...was, ...ids]) : new Set([...was].filter((id) => !ids.includes(id))),
    );
  };
  const sessions = useMemo(() => keptSessions(entries ?? [], filter), [entries, filter]);
  return (
    <Page
      width="wide"
      keepPlace="agents"
      header={
        <PageHeader
          title={t.shell.agents}
          leading={<PageNav />}
          actions={[reload.action]}
          onAction={reload.refresh}
        />
      }
      toolbar={<AgentsToolbar entries={entries ?? []} filter={filter} onFilterChange={setFilter} />}
    >
      {!online && (
        <Notice tone="warning" icon={WifiOffIcon}>
          {t.agents.offline}
        </Notice>
      )}
      <NeedsHand />
      {byAge(sessions, (s) => s.ended_at).map(({ label, items }) => (
        <PageSection key={label} title={sectionTitle(label, items)}>
          <ul className="flex flex-col gap-2">
            {items.map((s) => (
              <SessionCard
                // Its first change, which is all that stays as it grows.
                key={s.entries.at(-1)!.id}
                session={s}
                open={s.entries.some((e) => opened.has(e.id))}
                onOpenChange={(open) => setOpen(s, open)}
              />
            ))}
          </ul>
        </PageSection>
      ))}
      {!entries ? (
        <Loading shape="rows" />
      ) : (
        sessions.length === 0 && <NothingHere entries={entries.length} filter={filter} />
      )}
      {hasMore && (
        <ChipButton className="self-center" onClick={loadMore}>
          {t.agents.loadOlder}
        </ChipButton>
      )}
    </Page>
  );
}

function NothingHere({ entries, filter }: { entries: number; filter: AgentFilter }) {
  const [title, detail] =
    entries === 0
      ? [t.agents.noChanges, t.agents.noChangesHint]
      : filter.agent || filter.target
        ? [t.agents.noMatch, t.agents.noMatchHint]
        : [t.agents.allReviewed, t.agents.allReviewedHint];
  return (
    <div className="rounded-lg border border-border bg-card p-6 text-center max-wide:p-4">
      <p className="text-sm font-semibold">{title}</p>
      <ListMessage className="mt-1 p-0">{detail}</ListMessage>
    </div>
  );
}
