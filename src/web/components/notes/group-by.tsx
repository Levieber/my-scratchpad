import { useState } from "react";

import { DEFAULT_GROUP_BY, type GroupBy } from "@/shared/layouts";
import { Button } from "@/web/components/shell/button";
import { Checkbox } from "@/web/components/shell/checkbox";
import { ChipSelect } from "@/web/components/shell/chip";
import { SingleChoice, SingleChoiceItem } from "@/web/components/shell/choice";
import { FormField } from "@/web/components/shell/form-field";
import { Popover, PopoverContent, PopoverTrigger } from "@/web/components/shell/popover";
import { Input } from "@/web/components/shell/text-input";
import { noneLabel } from "@/web/lib/board";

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

type PickerProps = { value: GroupBy; onChange: (next: GroupBy) => void };

/**
 * Choosing a board's columns: a tag prefix and its first columns, a list of tags, or the checklist;
 * and, but for the checklist, whether to show the column for notes in none of them. The draft
 * starts again from the value whenever it changes elsewhere (another device, a view's switch).
 */
export function GroupByPicker(props: PickerProps) {
  return <Picker key={JSON.stringify(props.value)} {...props} />;
}

function Picker({ value, onChange }: PickerProps) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<GroupBy["by"]>(value.by);
  // Starting another kind of grouping from the default's prefix and columns.
  const start = value.by === "prefix" ? value : DEFAULT_GROUP_BY;
  const [prefix, setPrefix] = useState(start.prefix);
  const [columns, setColumns] = useState((start.columns ?? []).join(", "));
  const [tags, setTags] = useState(value.by === "tags" ? value.tags.join(", ") : "");
  const [showNone, setShowNone] = useState(value.by === "checklist" || !value.hideNone);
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
      <PopoverTrigger render={<ChipSelect label="Columns" />}>
        {describeGroupBy(value)}
      </PopoverTrigger>
      <PopoverContent align="start" aria-label="Columns">
        <form
          className="flex flex-col gap-2.5"
          onSubmit={(e) => {
            e.preventDefault();
            if (!chosen) return;
            onChange(chosen);
            setOpen(false);
          }}
        >
          <SingleChoice<GroupBy["by"]>
            aria-label="Columns from"
            variant="outline"
            size="sm"
            spacing={0}
            value={mode}
            onValueChange={setMode}
          >
            {MODES.map(([key, label]) => (
              <SingleChoiceItem key={key} value={key} className="h-8 px-2.5 text-xs">
                {label}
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
          <Button type="submit" size="sm" className="self-end" disabled={!chosen}>
            Show
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  );
}
