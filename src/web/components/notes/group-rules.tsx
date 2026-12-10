import type { RowsBy } from "@/shared/layouts";
import { SingleChoice, SingleChoiceItem } from "@/web/components/shell/choice";
import { Input } from "@/web/components/shell/text-input";
import type { RulesDraft } from "@/web/lib/groups";

const RULES = [
  ["limit", "At most", (label: string) => `At most in ${label}`],
  ["latest", "Show latest", (label: string) => `Show the latest in ${label}`],
] as const;

/**
 * The Columns picker's table of each group's rules (#25): at most so many notes (over it, the
 * group says so) and how many of the latest to show. Empty is no rule.
 */
export function GroupRulesTable({
  groups,
  draft,
  onDraftChange,
}: {
  groups: readonly { key: string; label: string }[];
  draft: RulesDraft;
  onDraftChange: (next: RulesDraft) => void;
}) {
  if (!groups.length) return null;
  return (
    <table className="w-full text-caption">
      <thead className="text-left text-muted-foreground">
        <tr>
          <th className="pb-1 font-medium">Group</th>
          {RULES.map(([key, heading]) => (
            <th key={key} className="pb-1 pl-2 font-medium">
              {heading}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {groups.map(({ key, label }) => {
          const row = draft[key] ?? { limit: "", latest: "" };
          return (
            <tr key={key}>
              <th scope="row" className="max-w-24 truncate py-0.5 text-left font-normal">
                {label}
              </th>
              {RULES.map(([rule, , name]) => (
                <td key={rule} className="py-0.5 pl-2">
                  <Input
                    aria-label={name(label)}
                    inputMode="numeric"
                    className="h-8 w-16"
                    value={row[rule]}
                    onValueChange={(text) =>
                      onDraftChange({ ...draft, [key]: { ...row, [rule]: text } })
                    }
                  />
                </td>
              ))}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** A board's rows: one, or one per Space (shown so while every Space is). */
export function BoardRows({
  value,
  onValueChange,
}: {
  value: RowsBy | null;
  onValueChange: (next: RowsBy | null) => void;
}) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-caption text-muted-foreground">
        Board rows, while every Space shows
      </span>
      <SingleChoice
        aria-label="Board rows"
        variant="outline"
        size="sm"
        spacing={0}
        value={value ?? ""}
        onValueChange={(next) => onValueChange(next === "space" ? "space" : null)}
      >
        <SingleChoiceItem value="" className="h-8 px-2.5 text-xs">
          None
        </SingleChoiceItem>
        <SingleChoiceItem value="space" className="h-8 px-2.5 text-xs">
          A row per Space
        </SingleChoiceItem>
      </SingleChoice>
    </div>
  );
}
