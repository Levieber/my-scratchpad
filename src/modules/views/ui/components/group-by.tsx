import { useState } from "react";

import {
  DEFAULT_GROUP_BY,
  type GroupBy,
  type GroupRules,
  type RowsBy,
} from "@/modules/views/domain/layouts";
import { BoardRows, GroupRulesTable } from "@/modules/views/ui/components/group-rules";
import { noneLabel } from "@/modules/views/ui/helpers/board";
import { draftOf, groupsOf, rulesFromDraft } from "@/modules/views/ui/helpers/groups";
import { ChipSelect } from "@/shared/ui/components/content/chip";
import { Button } from "@/shared/ui/components/controls/button";
import { Checkbox } from "@/shared/ui/components/controls/checkbox";
import { SingleChoice, SingleChoiceItem } from "@/shared/ui/components/controls/choice";
import { FormField } from "@/shared/ui/components/controls/form-field";
import { Input } from "@/shared/ui/components/controls/text-input";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/ui/components/overlays/popover";
import { t } from "@/shared/ui/helpers/lang";

const MODES = [
  ["prefix", t.groups.tagPrefix],
  ["tags", t.common.tags],
  ["month", t.groups.month],
  ["checklist", t.groups.checklist],
] as const;

const list = (text: string) => [
  ...new Set(
    text
      .split(",")
      .map((tag) => tag.trim().toLowerCase())
      .filter(Boolean),
  ),
];

export const describeGroupBy = (g: GroupBy) =>
  g.by === "prefix"
    ? `${g.prefix}…`
    : g.by === "tags"
      ? g.tags.join(", ")
      : g.by === "month"
        ? `month(${g.property})`
        : t.groups.checklist.toLowerCase();

type PickerProps = {
  /** What the groups are where they are shown. */
  label: string;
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
 * list of tags, a date property by month, or the checklist; but for the checklist, whether to show the group for notes in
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
  const [property, setProperty] = useState(value.by === "month" ? value.property : "date");
  const [tags, setTags] = useState(value.by === "tags" ? value.tags.join(", ") : "");
  const [showNone, setShowNone] = useState(value.by === "checklist" || !value.hideNone);
  const [draft, setDraft] = useState(() => draftOf(rules ?? {}));
  const [rows, setRows] = useState(rowsBy ?? null);
  const hidden = !showNone && { hideNone: true };
  const next = (): GroupBy | null => {
    if (mode === "checklist") return { by: "checklist" };
    if (mode === "month") {
      const p = property.trim().toLowerCase();
      return p ? { by: "month", property: p, ...hidden } : null;
    }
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
            aria-label={t.groups.from(label)}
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
              <FormField label={t.groups.prefix}>
                <Input value={prefix} onValueChange={setPrefix} />
              </FormField>
              <FormField label={t.groups.firstColumns}>
                <Input
                  value={columns}
                  placeholder={t.groups.columnsExample}
                  onValueChange={setColumns}
                />
              </FormField>
            </>
          )}
          {mode === "month" && (
            <FormField label={t.groups.monthProperty}>
              <Input
                value={property}
                placeholder={t.groups.monthExample}
                onValueChange={setProperty}
              />
            </FormField>
          )}
          {mode === "tags" && (
            <FormField label={t.groups.columnTags}>
              <Input value={tags} placeholder={t.groups.tagsExample} onValueChange={setTags} />
            </FormField>
          )}
          {chosen && chosen.by !== "checklist" && (
            <Checkbox
              className="size-5"
              value={showNone}
              onValueChange={setShowNone}
              label={t.groups.showNone(noneLabel(chosen))}
            />
          )}
          {mode === "checklist" && (
            <p className="text-xs text-muted-foreground">{t.groups.checklistHelp}</p>
          )}
          {chosen && onRulesChange && (
            <GroupRulesTable groups={groupsOf(chosen)} draft={draft} onDraftChange={setDraft} />
          )}
          {onRowsByChange && <BoardRows value={rows} onValueChange={setRows} />}
          <Button type="submit" size="sm" className="self-end" disabled={!chosen}>
            {t.groups.show}
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  );
}
