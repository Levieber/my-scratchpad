import { ChipToggle } from "@/web/components/shell/chip";
import { MultiChoice, Segmented, SegmentedItem } from "@/web/components/shell/choice";
import { PageToolbar } from "@/web/components/shell/page";
import { FilterSelect } from "@/web/components/shell/select";
import { useWide } from "@/web/hooks/wide.hook";
import { type AgentFilter, agentsIn, targetsIn } from "@/web/lib/agents";
import type { ActivityEntry } from "@/web/lib/api";
import { t } from "@/web/lib/lang";

/** Whose changes the page lists, to what, and whether those reviewed are among them. */
export function AgentsToolbar({
  entries,
  filter,
  onFilterChange,
}: {
  entries: readonly ActivityEntry[];
  filter: AgentFilter;
  onFilterChange: (filter: AgentFilter) => void;
}) {
  const most = useWide() ? 4 : 2;
  const agents = agentsIn(entries, filter.agent);
  const agent = {
    value: filter.agent,
    onValueChange: (next: string) => onFilterChange({ ...filter, agent: next }),
  };
  return (
    <PageToolbar aria-label={t.agents.filter}>
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5">
        {agents.length > most ? (
          <FilterSelect
            label={t.agents.agentLabel}
            popupLabel={t.agents.pickAgent}
            listLabel={t.agents.title}
            allOption={{ label: t.agents.allAgents, triggerLabel: t.agents.anyAgent }}
            options={agents.map((a) => ({ value: a, label: a }))}
            search={{ label: t.agents.findAgent, empty: t.agents.noAgent }}
            {...agent}
          />
        ) : (
          <Segmented aria-label={t.agents.agent} className="max-w-full flex-initial" {...agent}>
            <SegmentedItem value="">{t.agents.anyAgent}</SegmentedItem>
            {agents.map((a) => (
              <SegmentedItem key={a} value={a} className="max-w-40 shrink">
                <span className="min-w-0 truncate">{a}</span>
              </SegmentedItem>
            ))}
          </Segmented>
        )}
        <FilterSelect
          label={t.agents.noteLabel}
          popupLabel={t.agents.pickTarget}
          listLabel={t.agents.targets}
          allOption={{ label: t.agents.allTargets }}
          options={targetsIn(entries).map((x) => ({ value: x.id, label: x.label }))}
          search={{ label: t.agents.findTarget, empty: t.agents.noTarget }}
          value={filter.target}
          onValueChange={(target) => onFilterChange({ ...filter, target })}
        />
        <MultiChoice
          aria-label={t.agents.reviewedChanges}
          value={filter.reviewed ? ["reviewed"] : []}
          onValueChange={(chosen) =>
            onFilterChange({ ...filter, reviewed: chosen.includes("reviewed") })
          }
        >
          <ChipToggle value="reviewed">{t.agents.showReviewed}</ChipToggle>
        </MultiChoice>
      </div>
    </PageToolbar>
  );
}
