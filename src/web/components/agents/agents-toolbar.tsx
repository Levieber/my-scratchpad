import { ChipToggle } from "@/web/components/shell/chip";
import { MultiChoice, Segmented, SegmentedItem } from "@/web/components/shell/choice";
import { ChoicePicker } from "@/web/components/shell/choice-picker";
import { PageToolbar } from "@/web/components/shell/page";
import { useWide } from "@/web/hooks/wide.hook";
import { type AgentFilter, agentsIn, targetsIn } from "@/web/lib/agents";
import type { ActivityEntry } from "@/web/lib/api";

const AGENT_WORDS = {
  label: "Agent:",
  pick: "Pick an agent",
  find: "Find an agent",
  list: "Agents",
  all: "All agents",
  missing: "No agent is called",
};

const NOTE_WORDS = {
  label: "Note:",
  pick: "Pick a note or view",
  find: "Find a note or view",
  list: "Notes and views",
  all: "All notes and views",
  missing: "No note or view changed is called",
};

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
          <ChoicePicker
            words={AGENT_WORDS}
            choices={agents.map((a) => ({ id: a, label: a }))}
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
        <ChoicePicker
          words={NOTE_WORDS}
          choices={targetsIn(entries)}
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
