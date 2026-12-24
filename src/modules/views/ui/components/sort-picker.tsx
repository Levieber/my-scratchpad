import { useState } from "react";

import { computingOf, formulaNames } from "@/modules/blocks/ui/helpers/computing";
import { runningNames } from "@/modules/formulas/domain/formula";
import { useProperties } from "@/modules/notes/ui/hooks/notes.hook";
import { type PropertyUse, propertiesIn } from "@/modules/properties/domain/properties";
import { TABLE_COLUMNS, type TableColumn } from "@/modules/views/domain/layouts";
import { columnOf, optionOf, sortOfOption } from "@/modules/views/domain/sorting";
import type { LayoutOptions } from "@/modules/views/ui/components/layout-settings";
import { TABLE_LABELS } from "@/modules/views/ui/helpers/table-labels";
import { propertyLabel } from "@/modules/views/ui/helpers/view-properties";
import { ChipSelect } from "@/shared/ui/components/content/chip";
import { SingleChoice, SingleChoiceItem } from "@/shared/ui/components/controls/choice";
import { Switch } from "@/shared/ui/components/controls/switch";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/ui/components/overlays/popover";
import { t } from "@/shared/ui/helpers/lang";

const LATEST = "";

// The latest and the most done are what one sorts these by to see first.
const startsBackwards = (name: string) => name === "progress" || name === "updated";

/**
 * How the notes are ordered, in every layout: the default (latest updated) or a column or a
 * property, and the direction; a number or money property may be ordered by its magnitude. The
 * choice is the view's `options.sort`, which the table's headers show and change too. The
 * properties offered are those in use, and the one the view names stays though no note has it.
 */
export function SortPicker({ options }: { options: LayoutOptions }) {
  return <SortControl options={options} inUse={useProperties()} />;
}

/**
 * The same control where the app can't ask which properties are in use (a shared note's page, with
 * no token): those the notes shown carry, and only the columns a visitor may see.
 */
export function NotesSortPicker({
  options,
  notes,
  columns,
}: {
  options: LayoutOptions;
  notes: readonly { tags: readonly string[] }[];
  columns: readonly TableColumn[];
}) {
  return <SortControl options={options} inUse={propertiesIn(notes)} columns={columns} />;
}

function SortControl({
  options,
  inUse,
  columns = TABLE_COLUMNS,
}: {
  options: LayoutOptions;
  inUse: readonly PropertyUse[];
  columns?: readonly TableColumn[];
}) {
  const [open, setOpen] = useState(false);
  const sort = sortOfOption(options.get("sort"));
  const column = sort && columnOf(sort);
  const chosen = sort ? sort.by : LATEST;
  // A running sum adds up in the sort's order: it can't be the sort, nor be left without one.
  const running = runningNames(computingOf(options).formula);
  // A formula of the view orders its notes like a property does, over every match.
  const properties = [
    ...new Set([
      ...inUse.map((p) => p.name),
      ...formulaNames(options.get("formulas")),
      ...(sort && !column ? [sort.by] : []),
    ]),
  ];
  const numeric = inUse.some(
    (p) => p.name === chosen && p.types.some((x) => x === "number" || x === "money"),
  );
  const name = !sort
    ? t.sort.latest
    : column
      ? TABLE_LABELS[column]
      : sort.abs
        ? `|${propertyLabel(sort.by)}|`
        : propertyLabel(sort.by);

  const set = (by: string, desc: boolean, abs = false) =>
    options.set(
      "sort",
      by === LATEST ? null : optionOf({ by, desc, ...(abs && { abs: true as const }) }),
    );

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <ChipSelect
            label={`${t.sort.label}:`}
            aria-label={`${t.sort.label}: ${sort ? t.sort.inOrder(name, sort.desc) : name}`}
          />
        }
      >
        {sort ? `${name} ${sort.desc ? "↓" : "↑"}` : name}
      </PopoverTrigger>
      <PopoverContent
        align="start"
        aria-label={t.sort.popup}
        className="w-80 max-w-[calc(100vw-1rem)] gap-3"
      >
        <SingleChoice
          aria-label={t.sort.listLabel}
          orientation="vertical"
          spacing={0.5}
          className="max-h-72 w-full overflow-y-auto"
          value={chosen}
          onValueChange={(by) =>
            set(by, sort ? sort.desc : startsBackwards(by), by === sort?.by && sort.abs === true)
          }
        >
          {(!sort || running.size === 0) && <SortItem value={LATEST}>{t.sort.latest}</SortItem>}
          {columns.map((c) => (
            <SortItem key={c} value={c}>
              {TABLE_LABELS[c]}
            </SortItem>
          ))}
          {properties
            .filter((p) => !(TABLE_COLUMNS as readonly string[]).includes(p) && !running.has(p))
            .map((p) => (
              <SortItem key={p} value={p}>
                {propertyLabel(p)}
              </SortItem>
            ))}
        </SingleChoice>
        {sort && (
          <>
            <SingleChoice
              aria-label={t.sort.direction}
              orientation="horizontal"
              spacing={0.5}
              className="grid w-full grid-cols-2"
              value={sort.desc ? "desc" : "asc"}
              onValueChange={(d) => set(sort.by, d === "desc", sort.abs === true)}
            >
              <SortItem value="asc">{t.sort.ascending}</SortItem>
              <SortItem value="desc">{t.sort.descending}</SortItem>
            </SingleChoice>
            {(numeric || sort.abs) && !column && (
              <Switch
                label={t.sort.magnitude}
                labelClassName="whitespace-nowrap"
                value={sort.abs === true}
                onValueChange={(abs) => set(sort.by, sort.desc, abs)}
              />
            )}
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}

function SortItem({ value, children }: { value: string; children: string }) {
  return (
    <SingleChoiceItem value={value} size="sm" className="w-full justify-start font-normal">
      <span className="min-w-0 truncate">{children}</span>
    </SingleChoiceItem>
  );
}
