import { useState } from "react";

import { formulaNames, noteOnlyNames } from "@/modules/blocks/ui/helpers/computing";
import { compileNoteFormulas } from "@/modules/formulas/domain/formula";
import { usePropertiesData } from "@/modules/notes/ui/hooks/notes.hook";
import { useOnline } from "@/modules/offline/ui/hooks/online.hook";
import {
  type HighlightRule,
  type Layout,
  readHighlightRules,
  readPropertyNames,
  readFormulaLines,
  readTotalLines,
  readTableColumns,
  readTableNarrow,
  TABLE_COLUMNS,
  type TableNarrow,
} from "@/modules/views/domain/layouts";
import { HighlightsForm } from "@/modules/views/ui/components/highlights-picker";
import type { LayoutOptions } from "@/modules/views/ui/components/layout-settings";
import { NarrowTable } from "@/modules/views/ui/components/narrow-table";
import { LinesForm, TotalsForm } from "@/modules/views/ui/components/totals-picker";
import { TABLE_LABELS } from "@/modules/views/ui/helpers/table-labels";
import { ChipButton } from "@/shared/ui/components/content/chip";
import { FilterMultiSelect } from "@/shared/ui/components/controls/multi-select";
import {
  MultiSelectList,
  type MultiSelectOption,
} from "@/shared/ui/components/controls/multi-select-popover";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/ui/components/controls/tabs";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/ui/components/overlays/popover";
import { t } from "@/shared/ui/helpers/lang";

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
  noteOnly,
  options,
  unread,
  onShownChange,
  onRulesChange,
  onTotalsChange,
  onFormulasChange,
  narrow,
  onNarrowChange,
}: {
  /** How a table shows on a phone; left out for the other layouts. */
  narrow?: TableNarrow | undefined;
  onNarrowChange: (next: TableNarrow) => void;
  shown: readonly string[];
  rules: readonly HighlightRule[];
  totals: readonly string[];
  formulas: readonly string[];
  /** Names the formulas read that only a note's inputs can give. */
  noteOnly: readonly string[];
  onTotalsChange: (next: string[]) => void;
  onFormulasChange: (next: string[]) => void;
  options: readonly MultiSelectOption[];
  /** What to say of the list in place of "none", while the properties aren't read. */
  unread?: string | undefined;
  onShownChange: (next: string[]) => void;
  onRulesChange: (next: HighlightRule[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const label = [
    shown.length ? t.properties.showCount(shown.length) : t.properties.show,
    rules.length > 0 && t.properties.highlightCount(rules.length),
    totals.length > 0 && t.properties.totalsCount(totals.length),
    formulas.length > 0 && t.properties.formulasCount(formulas.length),
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<ChipButton />}>{label}</PopoverTrigger>
      <PopoverContent
        align="start"
        aria-label={t.properties.propertiesAndHighlights}
        className="w-[min(28rem,calc(100vw-1.5rem))]"
      >
        <Tabs defaultValue="show" className="gap-2">
          <TabsList
            aria-label={t.properties.viewOptions}
            className="w-full justify-start overflow-x-auto"
          >
            <TabsTrigger value="show">{t.properties.show}</TabsTrigger>
            <TabsTrigger value="highlights">{t.properties.highlights}</TabsTrigger>
            <TabsTrigger value="totals">{t.properties.totals}</TabsTrigger>
            <TabsTrigger value="formulas">{t.properties.formulas}</TabsTrigger>
          </TabsList>
          <TabsContent value="show" className="flex flex-col gap-2">
            <MultiSelectList
              label={t.properties.pickShown}
              listLabel={t.properties.shownList}
              options={options}
              emptyListMessage={unread}
              value={shown}
              onValueChange={onShownChange}
              search={{ label: t.properties.find, empty: t.properties.noneNamed }}
            />
            {narrow && <NarrowTable value={narrow} onChange={onNarrowChange} />}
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
                compileNoteFormulas(all, []);
              }}
              label={t.properties.formulasLines}
              help={t.properties.formulasHelp}
              example={t.properties.formulasExample}
              notice={
                noteOnly.length
                  ? t.properties.formulasNoteOnly(noteOnly.join(", "), noteOnly.length)
                  : undefined
              }
            />
          </TabsContent>
        </Tabs>
      </PopoverContent>
    </Popover>
  );
}

/**
 * Choosing what a view shows of its notes' properties: which, in the order picked (a column each
 * in a table), and its highlight rules. The choices are the properties in use; what the view
 * already names stays choosable though no note has it now.
 */
export function PropertiesPicker({
  options,
  layout,
  table = layout === "table",
}: {
  options: LayoutOptions;
  layout: Layout;
  /** Whether a table was chosen, even where a phone shows the list for it. */
  table?: boolean;
}) {
  const read = usePropertiesData();
  const online = useOnline();
  const inUse = read ?? [];
  const shown = readPropertyNames(options.get("properties"));
  const rules = readHighlightRules(options.get("highlight"));
  const totals = readTotalLines(options.get("totals"));
  const formulas = readFormulaLines(options.get("formulas"));
  // A formula's name is a column to show, like a property's.
  const names = [...new Set([...inUse.map((p) => p.name), ...formulaNames(formulas), ...shown])];
  const meta = new Map(inUse.map((p) => [p.name, p.notes]));
  const columns = readTableColumns(options.get("tableColumns")) ?? TABLE_COLUMNS;
  if (!names.length && !rules.length && !totals.length && !formulas.length && !table) return null;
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
        narrow={table ? readTableNarrow(options.get("tableNarrow")) : undefined}
        onNarrowChange={(next) => options.set("tableNarrow", next === "list" ? null : next)}
        shown={shown}
        rules={rules}
        totals={totals}
        formulas={formulas}
        unread={
          read === undefined ? (online ? t.common.loading : t.common.offlineUnread) : undefined
        }
        noteOnly={noteOnlyNames(formulas, new Set(inUse.map((p) => p.name)))}
        onTotalsChange={(next) => options.set("totals", next.length ? next : null)}
        onFormulasChange={(next) => options.set("formulas", next.length ? next : null)}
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
