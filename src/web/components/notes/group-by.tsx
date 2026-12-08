import { Field } from "@base-ui/react/field";
import { useState } from "react";

import { DEFAULT_GROUP_BY, type GroupBy } from "@/shared/layouts";
import { ChipSelect } from "@/web/components/shell/chip";
import { FormField } from "@/web/components/shell/form-field";
import { Button } from "@/web/components/ui/button";
import { Checkbox } from "@/web/components/ui/checkbox";
import { Input } from "@/web/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/web/components/ui/popover";
import { RadioToggle, RadioToggleGroup } from "@/web/components/ui/toggle-group";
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

/**
 * Choosing a board's columns: a tag prefix and its first columns, a list of tags, or the checklist;
 * and, but for the checklist, whether to show the column for notes in none of them.
 */
export function GroupByPicker({
  value,
  onChange,
}: {
  value: GroupBy;
  onChange: (next: GroupBy) => void;
}) {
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
          <RadioToggleGroup
            aria-label="Columns from"
            variant="outline"
            size="sm"
            spacing={0}
            value={mode}
            onValueChange={(v) => {
              const picked = MODES.find(([key]) => key === v);
              if (picked) setMode(picked[0]);
            }}
          >
            {MODES.map(([key, label]) => (
              <RadioToggle key={key} value={key} className="h-8 px-2.5 text-xs">
                {label}
              </RadioToggle>
            ))}
          </RadioToggleGroup>
          {mode === "prefix" && (
            <>
              <FormField label="Tags starting with">
                <Input value={prefix} onChange={(e) => setPrefix(e.target.value)} />
              </FormField>
              <FormField label="First columns, in order">
                <Input
                  value={columns}
                  placeholder="todo, doing, done"
                  onChange={(e) => setColumns(e.target.value)}
                />
              </FormField>
            </>
          )}
          {mode === "tags" && (
            <FormField label="A column per tag, in order">
              <Input
                value={tags}
                placeholder="urgent, later"
                onChange={(e) => setTags(e.target.value)}
              />
            </FormField>
          )}
          {chosen && chosen.by !== "checklist" && (
            <Field.Root>
              <Field.Label className="flex items-center gap-2 text-sm">
                <Checkbox className="size-5" checked={showNone} onCheckedChange={setShowNone} />
                Show “{noneLabel(chosen)}”
              </Field.Label>
            </Field.Root>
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
