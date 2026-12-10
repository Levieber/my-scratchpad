import { useState } from "react";

import { DEFAULT_GROUP_BY, type GroupBy, type GroupRules, type RowsBy } from "@/shared/layouts";
import { BoardRows, GroupRulesTable } from "@/web/components/notes/group-rules";
import { Button } from "@/web/components/shell/button";
import { Checkbox } from "@/web/components/shell/checkbox";
import { ChipSelect } from "@/web/components/shell/chip";
import { SingleChoice, SingleChoiceItem } from "@/web/components/shell/choice";
import { FormField } from "@/web/components/shell/form-field";
import { Popover, PopoverContent, PopoverTrigger } from "@/web/components/shell/popover";
import { Input } from "@/web/components/shell/text-input";
import { noneLabel } from "@/web/lib/board";
import { draftOf, groupsOf, rulesFromDraft } from "@/web/lib/groups";

const MODES = [
  ["prefix", "Tag prefix"],
  ["tags", "Tags"],
  ["checklist", "Checklist"],
] as const;

const list = (text: string) => [
  ...new Set(
    text
      .split(",")
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean),
  ),
];

export const describeGroupBy = (g: GroupBy) =>
  g.by === "prefix" ? `${g.prefix}…` : g.by === "tags" ? g.tags.join(", ") : "checklist";

type PickerProps = {
  /** What the groups are where they are shown. */
  label: "Columns" | "Sections";
  value: GroupBy;
  onChange: (next: GroupBy) => void;
  /** Each group's rules (at most, show latest): left out where they can't be set. */
  rules?: Record<string, GroupRules>;
  onRulesChange?: (next: Record<string, GroupRules>) => void;
  /** A board's rows: left out for Sections. */
  rowsBy?: RowsBy | null;
  onRowsByChange?: (next: RowsBy | null) => void;
};

/**
 * Choosing how notes are grouped, on a Board or in Sections: a tag prefix and its first groups, a
 * list of tags, or the checklist; but for the checklist, whether to show the group for notes in
 * none of them; each group's rules; and a board's rows. The draft starts again from the value
 * whenever it changes elsewhere (another device, a view's switch).
 */
export function GroupByPicker(props: PickerProps) {
  return <Picker key={JSON.stringify([props.value, props.rules, props.rowsBy])} {...props} />;
}

function Picker({
  label,
  value,
  onChange,
  rules,
  onRulesChange,
  rowsBy,
  onRowsByChange,
}: PickerProps) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<GroupBy["by"]>(value.by);
  // Starting another kind of grouping from the default's prefix and columns.
  const start = value.by === "prefix" ? value : DEFAULT_GROUP_BY;
  const [prefix, setPrefix] = useState(start.prefix);
  const [columns, setColumns] = useState((start.columns ?? []).join(", "));
  const [tags, setTags] = useState(value.by === "tags" ? value.tags.join(", ") : "");
  const [showNone, setShowNone] = useState(value.by === "checklist" || !value.hideNone);
  const [draft, setDraft] = useState(() => draftOf(rules ?? {}));
  const [rows, setRows] = useState(rowsBy ?? null);
  const hidden = !showNone && { hideNone: true };
  const next = (): GroupBy | null => {
    if (mode === "checklist") return { by: "checklist" };
    if (mode === "tags")
      return list(tags).length ? { by: "tags", tags: list(tags), ...hidden } : null;
    const p = prefix.trim().toLowerCase();
    return p ? { by: "prefix", prefix: p, columns: list(columns), ...hidden } : null;
  };
  const chosen = next();

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<ChipSelect label={label} />}>
        {describeGroupBy(value)}
      </PopoverTrigger>
      <PopoverContent align="start" aria-label={label}>
        <form
          className="flex flex-col gap-2.5"
          onSubmit={(e) => {
            e.preventDefault();
            if (!chosen) return;
            onChange(chosen);
            const typed = rulesFromDraft(draft);
            if (JSON.stringify(typed) !== JSON.stringify(rules ?? {})) onRulesChange?.(typed);
            if (rows !== (rowsBy ?? null)) onRowsByChange?.(rows);
            setOpen(false);
          }}
        >
          <SingleChoice<GroupBy["by"]>
            aria-label={`${label} from`}
            variant="outline"
            size="sm"
            spacing={0}
            value={mode}
            onValueChange={setMode}
          >
            {MODES.map(([key, name]) => (
              <SingleChoiceItem key={key} value={key} className="h-8 px-2.5 text-xs">
                {name}
              </SingleChoiceItem>
            ))}
          </SingleChoice>
          {mode === "prefix" && (
            <>
              <FormField label="Tags starting with">
                <Input value={prefix} onValueChange={setPrefix} />
              </FormField>
              <FormField label="First columns, in order">
                <Input value={columns} placeholder="todo, doing, done" onValueChange={setColumns} />
              </FormField>
            </>
          )}
          {mode === "tags" && (
            <FormField label="A column per tag, in order">
              <Input value={tags} placeholder="urgent, later" onValueChange={setTags} />
            </FormField>
          )}
          {chosen && chosen.by !== "checklist" && (
            <Checkbox
              className="size-5"
              value={showNone}
              onValueChange={setShowNone}
              label={`Show “${noneLabel(chosen)}”`}
            />
          )}
          {mode === "checklist" && (
            <p className="text-xs text-muted-foreground">
              No tasks, to do, under way, done: read from each note's checkboxes, so notes move by
              ticking them.
            </p>
          )}
          {chosen && onRulesChange && (
            <GroupRulesTable groups={groupsOf(chosen)} draft={draft} onDraftChange={setDraft} />
          )}
          {onRowsByChange && <BoardRows value={rows} onValueChange={setRows} />}
          <Button type="submit" size="sm" className="self-end" disabled={!chosen}>
            Show
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  );
}
