import { useState } from "react";

import { compileNoteFormulas, parseInput } from "@/shared/formula";
import {
  type HighlightRule,
  type Layout,
  readHighlightRules,
  readPropertyNames,
  readFormulaLines,
  readInputLines,
  readTotalLines,
  readTableColumns,
  TABLE_COLUMNS,
} from "@/shared/layouts";
import { HighlightsForm } from "@/web/components/notes/highlights-picker";
import type { LayoutOptions } from "@/web/components/notes/layout-settings";
import { LinesForm, TotalsForm } from "@/web/components/notes/totals-picker";
import { ChipButton } from "@/web/components/shell/chip";
import { FilterMultiSelect } from "@/web/components/shell/multi-select";
import {
  MultiSelectList,
  type MultiSelectOption,
} from "@/web/components/shell/multi-select-popover";
import { Popover, PopoverContent, PopoverTrigger } from "@/web/components/shell/popover";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/web/components/shell/tabs";
import { useProperties } from "@/web/hooks/notes.hook";
import { formulaNames } from "@/web/lib/computing";
import { t } from "@/web/lib/lang";
import { TABLE_LABELS } from "@/web/lib/table-labels";

// The title is always shown, so it isn't one to choose.
const CHOOSABLE_COLUMNS = TABLE_COLUMNS.filter((c) => c !== "title").map((c) => ({
  value: c,
  label: TABLE_LABELS[c],
}));

/**
 * Which properties a view shows and how its highlight rules draw them, in one chip: two tabs of a
 * popover, so the toolbar spends one control on both.
 */
function PropertiesAndHighlights({
  shown,
  rules,
  totals,
  formulas,
  inputs,
  options,
  onShownChange,
  onRulesChange,
  onTotalsChange,
  onFormulasChange,
  onInputsChange,
}: {
  shown: readonly string[];
  rules: readonly HighlightRule[];
  totals: readonly string[];
  formulas: readonly string[];
  inputs: readonly string[];
  onTotalsChange: (next: string[]) => void;
  onFormulasChange: (next: string[]) => void;
  onInputsChange: (next: string[]) => void;
  options: readonly MultiSelectOption[];
  onShownChange: (next: string[]) => void;
  onRulesChange: (next: HighlightRule[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const label = [
    shown.length ? t.properties.showCount(shown.length) : t.properties.show,
    rules.length > 0 && t.properties.highlightCount(rules.length),
    totals.length > 0 && t.properties.totalsCount(totals.length),
    formulas.length > 0 && t.properties.formulasCount(formulas.length),
    inputs.length > 0 && t.properties.inputsCount(inputs.length),
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<ChipButton />}>{label}</PopoverTrigger>
      <PopoverContent align="start" aria-label={t.properties.propertiesAndHighlights}>
        <Tabs defaultValue="show" className="gap-2">
          <TabsList aria-label={t.properties.viewOptions}>
            <TabsTrigger value="show">{t.properties.show}</TabsTrigger>
            <TabsTrigger value="highlights">{t.properties.highlights}</TabsTrigger>
            <TabsTrigger value="totals">{t.properties.totals}</TabsTrigger>
            <TabsTrigger value="formulas">{t.properties.formulas}</TabsTrigger>
            <TabsTrigger value="inputs">{t.properties.inputs}</TabsTrigger>
          </TabsList>
          <TabsContent value="show" className="flex flex-col gap-2">
            <MultiSelectList
              label={t.properties.pickShown}
              listLabel={t.properties.shownList}
              options={options}
              value={shown}
              onValueChange={onShownChange}
              search={{ label: t.properties.find, empty: t.properties.noneNamed }}
            />
          </TabsContent>
          <TabsContent value="highlights">
            <HighlightsForm rules={rules} onChange={onRulesChange} onDone={() => setOpen(false)} />
          </TabsContent>
          <TabsContent value="totals">
            <TotalsForm lines={totals} onChange={onTotalsChange} onDone={() => setOpen(false)} />
          </TabsContent>
          <TabsContent value="formulas">
            <LinesForm
              lines={formulas}
              onChange={onFormulasChange}
              onDone={() => setOpen(false)}
              // Checked together: a name used twice, or a loop, is the error of the line it is in.
              check={(_line, all) => {
                compileNoteFormulas(all, inputNames(inputs));
              }}
              label={t.properties.formulasLines}
              help={t.properties.formulasHelp}
              example={t.properties.formulasExample}
            />
          </TabsContent>
          <TabsContent value="inputs">
            <LinesForm
              lines={inputs}
              onChange={onInputsChange}
              onDone={() => setOpen(false)}
              check={(line) => parseInput(line)}
              label={t.properties.inputsLines}
              help={t.properties.inputsHelp}
              example={t.properties.inputsExample}
            />
          </TabsContent>
        </Tabs>
      </PopoverContent>
    </Popover>
  );
}

const inputNames = (lines: readonly string[]) =>
  lines.flatMap((line) => {
    try {
      return [parseInput(line).name];
    } catch {
      return [];
    }
  });

/**
 * Choosing what a view shows of its notes' properties: which, in the order picked (a column each
 * in a table), and its highlight rules. The choices are the properties in use; what the view
 * already names stays choosable though no note has it now.
 */
export function PropertiesPicker({ options, layout }: { options: LayoutOptions; layout: Layout }) {
  const inUse = useProperties();
  const shown = readPropertyNames(options.get("properties"));
  const rules = readHighlightRules(options.get("highlight"));
  const totals = readTotalLines(options.get("totals"));
  const formulas = readFormulaLines(options.get("formulas"));
  const inputs = readInputLines(options.get("inputs"));
  // A formula's name is a column to show, like a property's.
  const names = [...new Set([...inUse.map((p) => p.name), ...formulaNames(formulas), ...shown])];
  const meta = new Map(inUse.map((p) => [p.name, p.notes]));
  const columns = readTableColumns(options.get("tableColumns")) ?? TABLE_COLUMNS;
  if (
    !names.length &&
    !rules.length &&
    !totals.length &&
    !formulas.length &&
    !inputs.length &&
    layout !== "table"
  )
    return null;
  return (
    <>
      {layout === "table" && (
        <FilterMultiSelect
          label={t.properties.tableColumns}
          popupLabel={t.properties.pickTableColumns}
          listLabel={t.properties.tableColumnsList}
          options={CHOOSABLE_COLUMNS}
          value={columns.filter((c) => c !== "title")}
          onValueChange={(next) => options.set("tableColumns", next)}
        />
      )}
      <PropertiesAndHighlights
        shown={shown}
        rules={rules}
        totals={totals}
        formulas={formulas}
        inputs={inputs}
        onTotalsChange={(next) => options.set("totals", next.length ? next : null)}
        onFormulasChange={(next) => options.set("formulas", next.length ? next : null)}
        onInputsChange={(next) => options.set("inputs", next.length ? next : null)}
        options={names.map((name) => ({ value: name, label: name, meta: meta.get(name) ?? 0 }))}
        onShownChange={(next) => {
          // Kept in the order they were picked, which is the order they show in.
          const kept = shown.filter((n) => next.includes(n));
          options.set("properties", [...kept, ...next.filter((n) => !kept.includes(n))]);
        }}
        onRulesChange={(next) => options.set("highlight", next)}
      />
    </>
  );
}
