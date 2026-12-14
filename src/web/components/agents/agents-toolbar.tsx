import { ChipToggle } from "@/web/components/shell/chip";
import { MultiChoice, Segmented, SegmentedItem } from "@/web/components/shell/choice";
import { PageToolbar } from "@/web/components/shell/page";
import { FilterSelect } from "@/web/components/shell/select";
import { useWide } from "@/web/hooks/wide.hook";
import { type AgentFilter, agentsIn, targetsIn } from "@/web/lib/agents";
import type { ActivityEntry } from "@/web/lib/api";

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
    <PageToolbar aria-label="Filter changes">
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5">
        {agents.length > most ? (
          <FilterSelect
            label="Agent:"
            popupLabel="Pick an agent"
            listLabel="Agents"
            allOption={{ label: "All agents" }}
            options={agents.map((a) => ({ value: a, label: a }))}
            search={{ label: "Find an agent", empty: "No agent is called" }}
            {...agent}
          />
        ) : (
          <Segmented aria-label="Agent" className="max-w-full flex-initial" {...agent}>
            <SegmentedItem value="">All</SegmentedItem>
            {agents.map((a) => (
              <SegmentedItem key={a} value={a} className="max-w-40 shrink">
                <span className="min-w-0 truncate">{a}</span>
              </SegmentedItem>
            ))}
          </Segmented>
        )}
        <FilterSelect
          label="Note:"
          popupLabel="Pick a note or view"
          listLabel="Notes and views"
          allOption={{ label: "All notes and views" }}
          options={targetsIn(entries).map((t) => ({ value: t.id, label: t.label }))}
          search={{ label: "Find a note or view", empty: "No note or view changed is called" }}
          value={filter.target}
          onValueChange={(target) => onFilterChange({ ...filter, target })}
        />
        <MultiChoice
          aria-label="Reviewed changes"
          value={filter.reviewed ? ["reviewed"] : []}
          onValueChange={(chosen) =>
            onFilterChange({ ...filter, reviewed: chosen.includes("reviewed") })
          }
        >
          <ChipToggle value="reviewed">Show reviewed</ChipToggle>
        </MultiChoice>
      </div>
    </PageToolbar>
  );
}
