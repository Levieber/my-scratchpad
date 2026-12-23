import { CHART_KINDS, type ChartKind } from "./chart";
// The shared component registry: every component a note body can embed, its supported versions,
// TOML schema, canonical examples, and parser. The PWA, shared pages, `GET /api/components`,
// `GET /llms.txt`, `pad components`, and MCP all read this registry so adding a component is one
// entry here plus its renderer.
//
// Components are pure data the app renders: no scripts, HTML, custom styles or external addresses.
// Blocks use TOML (`pad-view` v1 keeps its legacy `key: value` format for existing notes).
import type { SharedNote } from "./domain";
import { type Embed, EMBED_LIMITS, embedVersion, readEmbed } from "./embeds";
import {
  CHOICE_VALUE,
  FIELD_NAME,
  FORM_FIELD_TYPES,
  type FormField,
  type PadFormData,
} from "./forms";
import {
  compileNoteFormulas,
  FormulaError,
  type InputDef,
  parseGroup,
  parseInput,
  parseTotal,
} from "./formula";
import {
  type GroupRules,
  HIGHLIGHT_ICONS,
  HIGHLIGHT_STYLES,
  formulaOfRule,
  HIGHLIGHT_TONES,
  type HighlightRule,
  isFormulaRule,
  isObject,
  isTableColumn,
  LAYOUT_KEYS,
  readPropertyNames,
  readTableColumns,
  TABLE_COLUMNS,
  TABLE_NARROW,
  type TableNarrow,
  type TableColumn,
} from "./layouts";
import { DIALECT_VERSION } from "./markdown";
import { currencyCodes, dayRange, isTimeZone, parseWhen, propertyName } from "./properties";
import { HISTORY_LIMITS, HISTORY_ORDERS, type HistoryOrder } from "./property-history";
import { placeholderText, SHARED_FENCE } from "./shared-placeholders";
import { optionOf, readNoteSort } from "./sorting";
import { normTags } from "./tags";
import { parseToml } from "./toml";

export type PadViewData = Embed;

export type PadStatData = {
  label: string;
  query: string;
};

/** One total as a card (`pad-total`): a formula over a search, with its grouping and zone. */
export type PadTotalData = {
  label?: string;
  query: string;
  /** `Name = formula`, as shared/formula.ts reads it. */
  total: string;
  /** `category:` or `month:<property>`: one figure for each group. */
  group?: string;
  tz?: string;
};

/** A goal as a bar (`pad-progress`): a current total against a target, over one search. */
export type PadProgressData = {
  label: string;
  query: string;
  /** `Name = formula`, as shared/formula.ts reads it. */
  current: string;
  /** A literal (`5000`, `brl 5000`) or a formula (`total("#budget", sum(limit))`). */
  target: string;
  tz?: string;
};

/** How a property changed over one note's revisions (`pad-history`). */
export type PadHistoryData = {
  property: string;
  /** `this` (the note holding the block), or another note's id or title. */
  from: string;
  /** The property that dates a row. */
  date?: string;
  since?: string;
  until?: string;
  author?: string;
  order: HistoryOrder;
  limit: number;
  tz?: string;
  label?: string;
};

/** A chart (`pad-chart`) of the groups of a total, or of a property's history. */
export type PadChartData = { kind: ChartKind; tz?: string; label?: string } & (
  | { source: "totals"; query: string; total: string; group: string }
  | {
      source: "history";
      property: string;
      /** As `pad-history`'s `from`. */
      from: string;
      date?: string;
      since?: string;
      until?: string;
    }
);

/** A value typed into a note (`pad-input`): every view and total of the note reads it by name. */
export type PadInputData = InputDef;

export type NestableComponent =
  | { type: "pad-view"; version: number; data: PadViewData }
  | { type: "pad-stat"; version: number; data: PadStatData }
  | { type: "pad-total"; version: number; data: PadTotalData }
  | { type: "pad-progress"; version: number; data: PadProgressData }
  | { type: "pad-history"; version: number; data: PadHistoryData }
  | { type: "pad-chart"; version: number; data: PadChartData }
  | { type: "pad-input"; version: number; data: PadInputData };

/** The nestable components that show notes' figures: a `pad-input` only holds a value. */
export type ShowingComponent = Exclude<NestableComponent, { type: "pad-input" }>;

export type PadRowData = {
  items: NestableComponent[];
};

export type { PadFormData };

export type ParsedComponent =
  | NestableComponent
  | { type: "pad-form"; version: number; data: PadFormData }
  | { type: "pad-row"; version: number; data: PadRowData };

export type ComponentName = ParsedComponent["type"];

export const COMPONENT_NAMES = [
  "pad-view",
  "pad-stat",
  "pad-total",
  "pad-progress",
  "pad-history",
  "pad-chart",
  "pad-form",
  "pad-input",
  "pad-row",
] as const satisfies readonly ComponentName[];

export type ComponentError =
  | {
      kind: "toml";
      line?: number | undefined;
      column?: number | undefined;
      detail: string;
      unquotedHash?: boolean | undefined;
    }
  | { kind: "missingField"; field: string; item?: number | undefined }
  | { kind: "missingOneOf"; fields: readonly [string, string]; item?: number | undefined }
  | { kind: "invalidField"; field: string; expected: string; item?: number | undefined }
  | { kind: "emptyItems" }
  | { kind: "nestedRow"; item: number }
  | { kind: "unknownItemType"; itemType: string; item: number };

export type ComponentBlock =
  | { status: "ok"; component: ParsedComponent }
  | {
      status: "error";
      name: ComponentName;
      version: number;
      /** Everything wrong with it, in the order its fields are read. */
      errors: readonly ComponentError[];
    };

export type ComponentBlockResult = { status: "unknown" } | ComponentBlock;

export type ComponentFieldSpec = {
  readonly name: string;
  readonly type: string;
  readonly required: boolean;
  readonly description: string;
  readonly values?: readonly string[];
  readonly default?: string | number | boolean;
  /** The most a number counts for: a greater one reads as this. */
  readonly most?: number;
  /** For a table, or an array of them: the fields each entry holds. */
  readonly keys?: readonly string[];
};

export type ComponentExample = {
  readonly title: string;
  /** Complete fenced markdown block ready to paste into a note. */
  readonly block: string;
  /**
   * Optional sample notes illustrating what the component queries against. A title that comes again
   * is the same note, changed later.
   */
  readonly sample_data?: readonly { readonly title: string; readonly tags: readonly string[] }[];
};

/** The day the samples are written for: their dates are fixed, and `this-month` has to find them. */
export const SAMPLES_DAY = "2026-12-10";

/** An example with what it shows: its sample notes' page, or null for one that reads no notes. */
export type ComponentPreview = { readonly block: string; readonly note: SharedNote | null };

export type ComponentDoc = {
  readonly name: ComponentName;
  /** Current recommended version of the component. */
  readonly version: number;
  /** All fence versions supported by this app. */
  readonly versions: readonly number[];
  /** Fence info string for the latest version (e.g. `pad-view v2`, `pad-stat`, `pad-row`). */
  readonly fence: string;
  /** Syntax used by the latest version. */
  readonly format: "toml";
  readonly summary: string;
  /** Whether the component can be nested inside `pad-row`'s `[[items]]`. */
  readonly nestable: boolean;
  readonly fields: readonly ComponentFieldSpec[];
  readonly examples: readonly ComponentExample[];
};

export type ComponentsCatalog = {
  readonly dialect_version: number;
  readonly format: "toml";
  readonly rules: readonly string[];
  readonly components: readonly ComponentDoc[];
};

export const COMPONENT_RULES: readonly string[] = [
  "Write component blocks in TOML inside fenced code blocks (for example ```pad-view, ```pad-stat, or ```pad-row).",
  'In TOML, `#` starts a comment — quote text values containing `#` (for example `query = "#todo"`).',
  "Components are data the app renders: no scripts, HTML, custom styles or external addresses.",
  "Unversioned fences use the component's latest format (TOML); legacy `pad-view` `key: value` blocks continue to work.",
  "An unknown component name or a newer explicit fence version (`vN`) renders as a plain code block.",
];

type ParseOutcome<T> = { ok: true; data: T } | { ok: false; errors: readonly ComponentError[] };

const nonEmptyString = (value: unknown): string | null =>
  typeof value === "string" && value.trim() ? value.trim() : null;

const positiveInt = (value: unknown): number | null =>
  typeof value === "number" && Number.isInteger(value) && value >= 1 ? value : null;

/** What a table gets wrong, gathered while it is read, so a block tells it all at once. */
class Faults {
  private readonly errors: ComponentError[] = [];

  /** `item` is the table's place in a `pad-row`, from 1. */
  constructor(readonly item?: number) {}

  add(...errors: readonly ComponentError[]): undefined {
    this.errors.push(...errors);
  }

  invalid(field: string, expected: string) {
    return this.add({ kind: "invalidField", field, expected, ...this.at });
  }

  missing(field: string) {
    return this.add({ kind: "missingField", field, ...this.at });
  }

  missingOneOf(...fields: readonly [string, string]) {
    return this.add({ kind: "missingOneOf", fields, ...this.at });
  }

  /** A field that has to be there, as text. */
  text(table: Record<string, unknown>, field: string, expected = "a non-empty string") {
    if (table[field] === undefined) return this.missing(field);
    return this.optional(table, field, expected);
  }

  /** The text of a field that may be left out. */
  optional(
    table: Record<string, unknown>,
    field: string,
    expected = "a non-empty string",
    path = field,
  ) {
    if (table[field] === undefined) return undefined;
    return nonEmptyString(table[field]) ?? this.invalid(path, expected);
  }

  /** What was read; `data` is only asked for when nothing is wrong, so all it needs is there. */
  outcome<T>(data: () => T): ParseOutcome<T> {
    return this.errors.length ? { ok: false, errors: this.errors } : { ok: true, data: data() };
  }

  /** What `read` holds, or its errors kept with these. */
  take<T>(read: ParseOutcome<T>): T | undefined {
    return read.ok ? read.data : this.add(...read.errors);
  }

  private get at() {
    return this.item === undefined ? undefined : { item: this.item };
  }
}

function parseTomlOutcome(code: string): ParseOutcome<Record<string, unknown>> {
  const parsed = parseToml(code);
  if (parsed.ok) return { ok: true, data: parsed.value };
  const { message, line, column, unquotedHash } = parsed.error;
  return {
    ok: false,
    errors: [
      {
        kind: "toml",
        detail: message,
        ...(line !== undefined && { line }),
        ...(column !== undefined && { column }),
        ...(unquotedHash && { unquotedHash: true }),
      },
    ],
  };
}

/** A component's `parse` for a block that is one TOML table, in the only version there is. */
const fromToml =
  <T>(read: (table: Record<string, unknown>) => ParseOutcome<T>) =>
  (code: string) => {
    const table = parseTomlOutcome(code);
    return { ...(table.ok ? read(table.data) : table), version: 1 };
  };

function readSortValue(raw: unknown, faults: Faults): Embed["sort"] {
  if (raw === undefined) return undefined;
  const [by, order, extra] =
    typeof raw === "string" ? raw.trim().toLowerCase().split(/\s+/).filter(Boolean) : [];
  const read = by === undefined || by.startsWith("-") ? null : readNoteSort(by);
  if (!read || extra !== undefined || (order !== undefined && order !== "asc" && order !== "desc"))
    return faults.invalid(
      "sort",
      `"<column or property>" or "<column or property> desc": a table column (${TABLE_COLUMNS.join(", ")}), a property such as due, or abs(<property>)`,
    );
  return { by: optionOf(read).by, desc: order === "desc" };
}

const GROUP_KEYS = ["limit", "latest"] as const satisfies readonly (keyof GroupRules)[];

function readGroupsValue(raw: unknown, faults: Faults): Embed["groups"] {
  if (raw === undefined) return undefined;
  if (!isObject(raw)) return faults.invalid("groups", "a table of group rules");
  const out: Record<string, GroupRules> = {};
  for (const [key, entry] of Object.entries(raw)) {
    const group = key.replace(/^#/, "").trim().toLowerCase();
    if (!group) continue;
    if (!isObject(entry)) {
      faults.invalid(`groups.${key}`, "a table with optional limit and latest integers");
      continue;
    }
    const rules: GroupRules = {};
    for (const rule of GROUP_KEYS) {
      if (entry[rule] === undefined) continue;
      const n = positiveInt(entry[rule]);
      if (n === null) faults.invalid(`groups.${key}.${rule}`, "a positive integer");
      else rules[rule] = n;
    }
    if (rules.limit !== undefined || rules.latest !== undefined) out[group] = rules;
  }
  return Object.keys(out).length ? out : undefined;
}

const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((v) => typeof v === "string");

const quoted = (values: readonly string[], or = ", ") => values.map((v) => `"${v}"`).join(or);

/** Reads `[[highlight]]` rules: a property comparison, a tone, the word shown, a look. */
function readHighlightValue(value: unknown, faults: Faults): HighlightRule[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value))
    return faults.invalid("highlight", "an array of tables, each with `when`, `tone` and `label`");
  return value.flatMap((entry, at): HighlightRule[] => {
    const rule: Record<string, unknown> = isObject(entry) ? entry : {};
    const field = (name: string) => `highlight[${at}].${name}`;
    const when = typeof rule["when"] === "string" ? rule["when"].trim() : "";
    const on = typeof rule["on"] === "string" ? rule["on"].trim().toLowerCase() : "";
    if (isFormulaRule(when)) {
      // A condition written as a formula, judging the value of the property or formula `on`.
      checkTotal(formulaOfRule(when), field("when"), faults);
      if (!/^[a-z_][a-z0-9_]*$/.test(on))
        faults.invalid(field("on"), "the name of the property or formula whose value is coloured");
    } else if (!parseWhen(when))
      faults.invalid(
        field("when"),
        'a property comparison such as "due<today", or "= formula" with `on`',
      );
    const label =
      nonEmptyString(rule["label"]) ?? faults.invalid(field("label"), "a non-empty string");
    const tone =
      HIGHLIGHT_TONES.find((v) => v === rule["tone"]) ??
      faults.invalid(field("tone"), quoted(HIGHLIGHT_TONES));
    const style = HIGHLIGHT_STYLES.find((v) => v === rule["style"]);
    if (!style && rule["style"] !== undefined)
      faults.invalid(field("style"), quoted(HIGHLIGHT_STYLES, " or "));
    const icon = HIGHLIGHT_ICONS.find((v) => v === rule["icon"]);
    if (!icon && rule["icon"] !== undefined) faults.invalid(field("icon"), quoted(HIGHLIGHT_ICONS));
    if (!tone || !label) return [];
    return [
      {
        when,
        ...(isFormulaRule(when) && { on }),
        tone,
        label,
        ...(style && { style }),
        ...(icon && { icon }),
      },
    ];
  });
}

/** Tells a formula line that doesn't read, and where (characters into the line). */
function checkTotal(line: string, field: string, faults: Faults) {
  try {
    parseTotal(line);
  } catch (error) {
    if (!(error instanceof FormulaError)) throw error;
    faults.invalid(
      field,
      `a formula that reads (${error.message}, at character ${error.position + 1})`,
    );
  }
}

/**
 * A block's `formulas` (`name = expression`), checked as written: a loop of formulas is the error.
 * The inputs they read are the note's `pad-input` blocks, unknown here, so a name that is no
 * formula reads as a property or an input when the note is read.
 */
function readComputed(formulas: unknown, faults: Faults): string[] | undefined {
  if (formulas === undefined) return undefined;
  if (!isStringArray(formulas) || formulas.some((l) => !l.trim()))
    return faults.invalid("formulas", 'an array of "name = expression" lines');
  try {
    compileNoteFormulas(formulas, []);
  } catch (error) {
    if (!(error instanceof FormulaError)) throw error;
    return faults.invalid(
      "formulas",
      `a line that reads (${error.message}, at character ${error.position + 1})`,
    );
  }
  return formulas.map((l) => l.trim());
}

function readZone(value: unknown, faults: Faults): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string" || !isTimeZone(value.trim()))
    return faults.invalid("tz", 'an IANA time zone such as "America/Sao_Paulo"');
  return value.trim();
}

/** A count from 1, or `most` for a greater one. */
function readLimit(
  value: unknown,
  { default: usual, most }: typeof EMBED_LIMITS | typeof HISTORY_LIMITS,
  faults: Faults,
) {
  if (value === undefined) return usual;
  const n = positiveInt(value);
  if (n === null) faults.invalid("limit", `a positive integer (1–${most})`);
  return Math.min(n ?? usual, most);
}

/** One of `values`, ignoring case. */
function readChoice<T extends string>(
  table: Record<string, unknown>,
  field: string,
  values: readonly T[],
  expected: string,
  faults: Faults,
): T | undefined {
  const given = table[field];
  if (given === undefined) return undefined;
  const text = typeof given === "string" ? given.trim().toLowerCase() : "";
  return values.find((v) => v === text) ?? faults.invalid(field, expected);
}

/** Validates a TOML table for `pad-view v2` (also used for `type = "pad-view"` inside `pad-row`). */
function parseViewTable(table: Record<string, unknown>, item?: number): ParseOutcome<PadViewData> {
  const faults = new Faults(item);
  for (const field of ["query", "view"])
    if (table[field] !== undefined && typeof table[field] !== "string")
      faults.invalid(field, "a quoted string");
  const query = nonEmptyString(table["query"]) ?? undefined;
  const view = nonEmptyString(table["view"]) ?? undefined;
  const written = [table["query"], table["view"]];
  if (written.every((v) => v === undefined || (typeof v === "string" && !v.trim())))
    faults.missingOneOf("query", "view");

  const limit = readLimit(table["limit"], EMBED_LIMITS, faults);
  // A name that is no layout still shows, as a list (`shownLayout`), so it isn't refused here.
  const layout = faults
    .optional(table, "layout", `a layout name (${LAYOUT_KEYS.join(", ")})`)
    ?.toLowerCase();
  const group = faults
    .optional(table, "group", 'a tag prefix, "tags", or "checklist"')
    ?.toLowerCase();

  let columns: string[] | undefined;
  if (table["columns"] !== undefined) {
    if (!isStringArray(table["columns"])) faults.invalid("columns", "an array of strings");
    else {
      const cleaned = table["columns"]
        .map((c) => c.trim().replace(/^#/, "").toLowerCase())
        .filter(Boolean);
      if (cleaned.length) columns = cleaned;
    }
  }

  const none = readChoice(table, "none", ["hide", "show"], '"hide" or "show"', faults);
  const sort = readSortValue(table["sort"], faults);
  const rows = readChoice(table, "rows", ["space", "none"], '"space" or "none"', faults);
  const groups = readGroupsValue(table["groups"], faults);

  let properties: string[] | undefined;
  if (table["properties"] !== undefined) {
    if (!isStringArray(table["properties"]))
      faults.invalid("properties", "an array of property names");
    else properties = readPropertyNames(table["properties"]);
  }

  let tableColumns: TableColumn[] | undefined;
  if (table["table_columns"] !== undefined) {
    const list = table["table_columns"];
    const named = isStringArray(list) ? list.map((c) => c.trim().toLowerCase()) : null;
    if (!named?.every(isTableColumn))
      faults.invalid("table_columns", `an array of ${TABLE_COLUMNS.join(", ")}`);
    else tableColumns = readTableColumns(named) ?? undefined;
  }

  const tableNarrow: TableNarrow | undefined = TABLE_NARROW.find(
    (v) => v === table["table_narrow"],
  );
  if (!tableNarrow && table["table_narrow"] !== undefined)
    faults.invalid("table_narrow", '"list", "scroll" or "stacked"');

  const highlight = readHighlightValue(table["highlight"], faults);

  let totals: string[] | undefined;
  if (table["totals"] !== undefined) {
    const list = table["totals"];
    if (!isStringArray(list) || list.some((l) => !l.trim()))
      faults.invalid("totals", 'an array of "Name = formula" lines');
    else {
      for (const [at, line] of list.entries()) checkTotal(line, `totals[${at}]`, faults);
      totals = list.map((l) => l.trim());
    }
  }

  const formulas = readComputed(table["formulas"], faults);
  const tz = readZone(table["tz"], faults);

  return faults.outcome(() => ({
    ...(query && { query }),
    ...(view && { view }),
    ...(layout && { layout }),
    limit,
    ...(group && { group }),
    ...(columns && { columns }),
    ...(none && { none }),
    ...(sort && { sort }),
    ...(rows && { rows }),
    ...(groups && { groups }),
    ...(properties && { properties }),
    ...(tableColumns && { tableColumns }),
    ...(tableNarrow && { tableNarrow }),
    ...(highlight && { highlight }),
    ...(totals && { totals }),
    ...(formulas && { formulas }),
    ...(tz && { tz }),
  }));
}

/** Validates a TOML table for `pad-total`. */
function parseTotalTable(
  table: Record<string, unknown>,
  item?: number,
): ParseOutcome<PadTotalData> {
  const faults = new Faults(item);
  const query = faults.text(table, "query");
  const total = faults.text(table, "total", 'a "Name = formula" line');
  if (total) checkTotal(total, "total", faults);
  const label = faults.optional(table, "label");
  let group: string | undefined;
  if (table["group"] !== undefined) {
    const text = typeof table["group"] === "string" ? table["group"].trim().toLowerCase() : "";
    const month = /^month\(([^()\s]+)\)$/.exec(text);
    // `month(date)` as pad-view writes it; the API's own `month:date` and `category:` read too.
    group = month ? `month:${month[1]}` : text;
    if (!text || !parseGroup(group))
      faults.invalid("group", 'a tag prefix ending in ":", or "month(<date property>)"');
  }
  const tz = readZone(table["tz"], faults);
  return faults.outcome(() => ({
    ...(label && { label }),
    query: query!,
    total: total!,
    ...(group && { group }),
    ...(tz && { tz }),
  }));
}

/** Validates a TOML table for `pad-progress`. */
function parseProgressTable(
  table: Record<string, unknown>,
  item?: number,
): ParseOutcome<PadProgressData> {
  const faults = new Faults(item);
  const label = faults.text(table, "label");
  const query = faults.text(table, "query");
  const current = faults.text(table, "current", 'a "Name = formula" line');
  const target = faults.text(table, "target", "a value (`5000`, `brl 5000`) or a formula");
  if (current) checkTotal(current, "current", faults);
  if (target) checkTotal(target, "target", faults);
  const tz = readZone(table["tz"], faults);
  return faults.outcome(() => ({
    label: label!,
    query: query!,
    current: current!,
    target: target!,
    ...(tz && { tz }),
  }));
}

/** The formula of a `Name = formula` line, or of a bare formula such as a target of `brl 5000`. */
export const formulaOf = (line: string) => parseTotal(line).source.trim();

/** The names of the totals a goal's answer holds, which a client reads its figures by. */
export const PROGRESS_TOTALS = {
  current: "current",
  target: "target",
  percent: "percent",
} as const;

/**
 * The total lines a goal asks `GET /api/totals` for: the current value, the target and the
 * percentage between them. Every client sends these, so each shows the same figures.
 */
export const progressLines = (goal: Pick<PadProgressData, "current" | "target">): string[] => {
  const [current, target] = [formulaOf(goal.current), formulaOf(goal.target)];
  return [
    `${PROGRESS_TOTALS.current} = ${current}`,
    `${PROGRESS_TOTALS.target} = ${target}`,
    `${PROGRESS_TOTALS.percent} = percent(${current}, ${target})`,
  ];
};

/** Validates a TOML table for `pad-history`. */
function parseHistoryTable(
  table: Record<string, unknown>,
  item?: number,
): ParseOutcome<PadHistoryData> {
  const faults = new Faults(item);
  const named = (field: string) =>
    propertyName(nonEmptyString(table[field]) ?? "") ??
    faults.invalid(field, 'a property\'s name, without ":"');
  const property = table["property"] === undefined ? faults.missing("property") : named("property");
  const date = table["date"] === undefined ? undefined : named("date");
  const texts: Partial<Record<"from" | "author" | "label" | "since" | "until", string>> = {};
  for (const key of ["from", "author", "label", "since", "until"] as const) {
    const text = faults.optional(table, key);
    if (text) texts[key] = text;
  }
  for (const key of ["since", "until"] as const)
    // Any day does to tell whether it names one or a range.
    if (texts[key] !== undefined && !dayRange(texts[key], "2000-01-01"))
      faults.invalid(key, '"YYYY-MM-DD", or a range such as "this-year"');
  const limit = readLimit(table["limit"], HISTORY_LIMITS, faults);
  const given = table["order"] ?? "desc";
  const order =
    HISTORY_ORDERS.find((o) => o === given) ?? faults.invalid("order", '"desc" or "asc"');
  const tz = readZone(table["tz"], faults);
  return faults.outcome(() => ({
    property: property!,
    ...texts,
    from: texts.from ?? "this",
    ...(date && { date }),
    order: order!,
    limit,
    ...(tz && { tz }),
  }));
}

const HISTORY_SOURCE = ["property", "from", "date", "since", "until"] as const;
const TOTALS_SOURCE = ["query", "total", "group"] as const;

/** Validates a TOML table for `pad-chart`: one source, whole, and how it is drawn. */
function parseChartTable(
  table: Record<string, unknown>,
  item?: number,
): ParseOutcome<PadChartData> {
  const faults = new Faults(item);
  const history = HISTORY_SOURCE.some((k) => table[k] !== undefined);
  const totals = TOTALS_SOURCE.some((k) => table[k] !== undefined);
  if (history && totals)
    faults.invalid("property", "a history (`property`) or a total (`query`), not both");
  if (!history && !totals) faults.missingOneOf("query", "property");
  const given = table["kind"] ?? (history ? "line" : "bar");
  const kind = CHART_KINDS.find((k) => k === given) ?? faults.invalid("kind", '"bar" or "line"');
  const label = faults.optional(table, "label");
  const look = () => ({ kind: kind!, ...(label && { label }) });
  if (history && !totals) {
    // Only its own fields: what else `pad-history` reads is unknown here, so ignored.
    const source = Object.fromEntries([...HISTORY_SOURCE, "tz"].map((key) => [key, table[key]]));
    const read = faults.take(parseHistoryTable(source, item));
    return faults.outcome(() => {
      const { property, from, date, since, until, tz } = read!;
      return {
        source: "history",
        ...look(),
        property,
        from,
        ...(date && { date }),
        ...(since && { since }),
        ...(until && { until }),
        ...(tz && { tz }),
      };
    });
  }
  if (history || !totals) return faults.outcome(() => undefined as never);
  if (table["group"] === undefined) faults.missing("group");
  const { label: _label, ...source } = table;
  const read = faults.take(parseTotalTable(source, item));
  return faults.outcome(() => {
    const { query, total, group, tz } = read!;
    return { source: "totals", ...look(), query, total, group: group!, ...(tz && { tz }) };
  });
}

/** Validates a TOML table for `pad-stat`. */
function parseStatTable(table: Record<string, unknown>, item?: number): ParseOutcome<PadStatData> {
  const faults = new Faults(item);
  const label = faults.text(table, "label");
  const query = faults.text(table, "query");
  return faults.outcome(() => ({ label: label!, query: query! }));
}

type RegistryEntry<N extends ComponentName = ComponentName> = ComponentDoc & {
  readonly name: N;
  /**
   * Parses raw block source for a supported version of this component (`explicitVersion` is
   * undefined when the fence omits `vN`, meaning use the component's latest default format).
   */
  readonly parse: (
    code: string,
    explicitVersion: number | undefined,
  ) =>
    | { ok: true; version: number; data: Extract<ParsedComponent, { type: N }>["data"] }
    | { ok: false; version: number; errors: readonly ComponentError[] };
  /** Parses an already-decoded TOML table when nested inside `pad-row`'s `[[items]]`. */
  readonly parseNested?: (
    table: Record<string, unknown>,
    item: number,
  ) => ParseOutcome<Extract<NestableComponent, { type: N }>["data"]>;
};

const padViewEntry: RegistryEntry<"pad-view"> = {
  name: "pad-view",
  version: 2,
  versions: [1, 2],
  fence: "pad-view",
  format: "toml",
  summary:
    "Shows live notes from a search query or saved view in any layout (list, grid, table, board, sections, pages). Uses TOML by default; legacy v1 `key: value` blocks continue to work.",
  nestable: true,
  fields: [
    {
      name: "query",
      type: "string",
      required: false,
      description:
        "Search query with operators (`#tag`, `author:`, `in:`, property comparisons). Either `query` or `view` is required. Quote values containing `#`.",
    },
    {
      name: "view",
      type: "string",
      required: false,
      description: "Saved view name (matched ignoring case). Either `query` or `view` is required.",
    },
    {
      name: "layout",
      type: "string",
      required: false,
      values: LAYOUT_KEYS,
      description: "Layout used to display the notes.",
    },
    {
      name: "limit",
      type: "integer",
      required: false,
      default: EMBED_LIMITS.default,
      most: EMBED_LIMITS.most,
      description: `Maximum notes shown (1–${EMBED_LIMITS.most}).`,
    },
    {
      name: "group",
      type: "string",
      required: false,
      description:
        'Board/sections grouping: a tag prefix (e.g. `"status:"`), `"tags"`, `"checklist"`, or `"month(<date property>)"` for a group per month, newest first.',
    },
    {
      name: "columns",
      type: "string[]",
      required: false,
      description: "Ordered column values or tags for the board/sections grouping.",
    },
    {
      name: "none",
      type: "string",
      required: false,
      values: ["hide", "show"],
      description: "Hide or show the ungrouped column on a board/sections layout.",
    },
    {
      name: "sort",
      type: "string",
      required: false,
      description: `Sort order, in any layout: \`"<name>"\` or \`"<name> desc"\`, where the name is a table column (${TABLE_COLUMNS.join(", ")}), a property such as \`due\`, or \`abs(<property>)\` for the magnitude of a number or money.`,
    },
    {
      name: "rows",
      type: "string",
      required: false,
      values: ["space", "none"],
      description:
        'Board rows: `"space"` for one swimlane per Space, or `"none"` to clear the saved view\'s.',
    },
    {
      name: "groups",
      type: "table",
      required: false,
      keys: GROUP_KEYS,
      description:
        "Per-group rules keyed by group name (`[groups.doing]`), each with optional positive integers `limit` (WIP cap) and `latest` (show N most recent).",
    },
    {
      name: "properties",
      type: "string[]",
      required: false,
      description:
        'Properties to show, in order: a column each in a table, a labelled value on cards and rows (e.g. `["date", "amount"]`). Replaces the saved view\'s.',
    },
    {
      name: "table_columns",
      type: "string[]",
      required: false,
      values: TABLE_COLUMNS,
      description: `Table columns besides the properties, in their usual order; the title always shows. Without it every column does (${TABLE_COLUMNS.join(", ")}). Replaces the saved view's.`,
    },
    {
      name: "table_narrow",
      type: "string",
      required: false,
      values: TABLE_NARROW,
      default: "list",
      description:
        "How a table shows where it doesn't fit, as on a phone: as a list, scrolling sideways, or each row stacked. Replaces the saved view's.",
    },
    {
      name: "highlight",
      type: "table[]",
      required: false,
      keys: ["when", "on", "tone", "label", "style", "icon"],
      description:
        'Rules highlighting a property value (`[[highlight]]`), each with `when` (a property comparison as in search: `"due<today"`, `"due<=3d"`, `"amount>1000"`; its property is the value highlighted and is shown even when `properties` does not list it), `tone` (`"danger"`, `"warning"` or `"success"`), `label` (the word shown beside the value) and, optionally, `style` (`"chip"`, the default, or `"text"`) and `icon` (`"calendar"`, `"clock"`, `"alert"`, `"check"` or `"flag"`; dates get a calendar by default). The first rule a value meets wins; notes in a "done" group are never highlighted. Replaces the saved view\'s.',
    },
    {
      name: "totals",
      type: "string[]",
      required: false,
      description:
        'Totals over every note the search finds, not the page shown: lines of `Name = formula` (`["Spent = abs(sum(amount))", "Bills = count()"]`, the `formulas` page). A table shows them in its footer, a board and sections for each group and overall. Money keeps its currency. Replaces the saved view\'s.',
    },
    {
      name: "formulas",
      type: "string[]",
      required: false,
      description:
        'Values computed for each note, lines of `name = expression` (`["days_left = days(today(), due)"]`, the `formulas` page): they read properties, the `pad-input` values of their note and earlier formulas, show as columns and card values when `properties` lists their names, can be sorted on, and totals can aggregate them (`sum(days_left)`). Replaces the saved view\'s.',
    },
    {
      name: "tz",
      type: "string",
      required: false,
      description:
        "IANA time zone (`\"America/Sao_Paulo\"`) the block's relative dates (`today`, `this-month`) are read in, so the owner and visitors of a shared page see the same period. Without it each reader's own zone is used (UTC when it has none).",
    },
  ],
  examples: [
    {
      title: "Filtered list",
      block: [
        "```pad-view",
        'query = "#launch #status:doing"',
        'layout = "list"',
        "limit = 10",
        "```",
      ].join("\n"),
      sample_data: [
        { title: "Fix the onboarding bug", tags: ["launch", "status:doing"] },
        { title: "Write the announcement post", tags: ["launch", "status:doing"] },
      ],
    },
    {
      title: "Status board with group limits",
      block: [
        "```pad-view",
        'query = "#launch"',
        'layout = "board"',
        'group = "status:"',
        'columns = ["todo", "doing", "done"]',
        'none = "hide"',
        "",
        "[groups.doing]",
        "limit = 2",
        "",
        "[groups.done]",
        "latest = 5",
        "```",
      ].join("\n"),
      sample_data: [
        { title: "Update pricing page", tags: ["launch", "status:todo"] },
        { title: "Fix the onboarding bug", tags: ["launch", "status:doing"] },
        { title: "Set up analytics", tags: ["launch", "status:done"] },
      ],
    },
    {
      title: "Table with property columns and highlighted deadlines",
      block: [
        "```pad-view",
        'query = "#task"',
        'layout = "table"',
        'properties = ["due", "amount"]',
        'table_columns = ["updated"]',
        "",
        "[[highlight]]",
        'when = "due<today"',
        'tone = "danger"',
        'label = "overdue"',
        "",
        "[[highlight]]",
        'when = "due<=3d"',
        'tone = "warning"',
        'label = "due soon"',
        "```",
      ].join("\n"),
      sample_data: [
        { title: "Send the invoice", tags: ["task", "due:2026-05-09", "amount:brl-250"] },
        { title: "Renew the domain", tags: ["task", "due:2026-06-01", "amount:usd-12"] },
      ],
    },
  ],
  parse: (code, explicitVersion) => {
    if (explicitVersion === 1) {
      const embed = readEmbed(code, "v1");
      return embed
        ? { ok: true, version: 1, data: embed }
        : {
            ok: false,
            version: 1,
            errors: [{ kind: "missingOneOf", fields: ["query", "view"] }],
          };
    }
    const parsed = parseTomlOutcome(code);
    if (parsed.ok) return { ...parseViewTable(parsed.data), version: 2 };
    // Unversioned fence: keep legacy v1 `key: value` blocks working (disjoint from TOML `=`).
    if (explicitVersion === undefined) {
      const legacy = readEmbed(code, "v1");
      if (legacy) return { ok: true, version: 1, data: legacy };
    }
    return { ...parsed, version: 2 };
  },
  parseNested: (table, item) => parseViewTable(table, item),
};

const padStatEntry: RegistryEntry<"pad-stat"> = {
  name: "pad-stat",
  version: 1,
  versions: [1],
  fence: "pad-stat",
  format: "toml",
  summary: "Displays a labelled count of notes matching a search query.",
  nestable: true,
  fields: [
    {
      name: "label",
      type: "string",
      required: true,
      description: "Short label shown above the count.",
    },
    {
      name: "query",
      type: "string",
      required: true,
      description:
        'Search query whose matching notes are counted. Quote values containing `#` (e.g. `query = "#launch #status:todo"`).',
    },
  ],
  examples: [
    {
      title: "Open task count",
      block: ["```pad-stat", 'label = "Open tasks"', 'query = "#launch #status:todo"', "```"].join(
        "\n",
      ),
      sample_data: [
        { title: "Update pricing page", tags: ["launch", "status:todo"] },
        { title: "Prepare press kit", tags: ["launch", "status:todo"] },
      ],
    },
  ],
  parse: fromToml((table) => parseStatTable(table)),
  parseNested: (table, item) => parseStatTable(table, item),
};

const padTotalEntry: RegistryEntry<"pad-total"> = {
  name: "pad-total",
  version: 1,
  versions: [1],
  fence: "pad-total",
  format: "toml",
  summary:
    "A card with one total (a formula, the `formulas` page) over every note a search finds; with `group`, a figure for each group. On a shared page only shared notes count.",
  nestable: true,
  fields: [
    {
      name: "query",
      type: "string",
      required: true,
      description: "Search whose notes are totalled. Quote values containing `#`.",
    },
    {
      name: "total",
      type: "string",
      required: true,
      description:
        'A `Name = formula` line (`"Spent = abs(sum(amount))"`). Money keeps its currency: a sum over several shows one figure for each.',
    },
    {
      name: "label",
      type: "string",
      required: false,
      description: "Heading of the card; the total's name without it.",
    },
    {
      name: "group",
      type: "string",
      required: false,
      description:
        'One figure for each group: a tag prefix ending in `:` (`"category:"`), or `"month(<date property>)"`, newest month first.',
    },
    {
      name: "tz",
      type: "string",
      required: false,
      description:
        "IANA time zone relative dates in `query` are read in, for the owner and visitors alike.",
    },
  ],
  examples: [
    {
      title: "This month's spending by category",
      block: [
        "```pad-total",
        'label = "Spent this month"',
        'query = "#bill #date:this-month"',
        'total = "Spent = abs(sum(amount))"',
        'group = "category:"',
        'tz = "America/Sao_Paulo"',
        "```",
      ].join("\n"),
      sample_data: [
        {
          title: "Groceries",
          tags: ["bill", "category:food", "date:2026-12-03", "amount:brl-120.50"],
        },
        { title: "Cinema", tags: ["bill", "category:fun", "date:2026-12-05", "amount:brl-45"] },
      ],
    },
  ],
  parse: fromToml((table) => parseTotalTable(table)),
  parseNested: (table, item) => parseTotalTable(table, item),
};

const textOf = (v: unknown) => (typeof v === "number" ? String(v) : typeof v === "string" ? v : "");

/** Validates a TOML table for `pad-input`. */
function parseInputTable(
  table: Record<string, unknown>,
  item?: number,
): ParseOutcome<PadInputData> {
  const faults = new Faults(item);
  const absent = ["name", "kind"].filter((field) => table[field] === undefined);
  for (const field of absent) faults.missing(field);
  const line = [
    textOf(table["name"]),
    textOf(table["label"]) || textOf(table["name"]),
    textOf(table["kind"]),
    textOf(table["value"]),
  ].join(" | ");
  let input: PadInputData | undefined;
  try {
    if (!absent.length) input = parseInput(line);
  } catch (error) {
    if (!(error instanceof FormulaError)) throw error;
    faults.invalid("name, kind or value", error.message);
  }
  return faults.outcome(() => input!);
}

const padInputEntry: RegistryEntry<"pad-input"> = {
  name: "pad-input",
  version: 1,
  versions: [1],
  fence: "pad-input",
  format: "toml",
  summary:
    "A value typed into the note, shown as a field: every `pad-view` and `pad-total` of the note (and their formulas) reads it by `name`. Editing the field rewrites its `value` in the note, so it keeps its history and agents see it. A shared page computes with it but shows no field.",
  nestable: true,
  fields: [
    {
      name: "name",
      type: "string",
      required: true,
      description: "One word (letters, digits, `_`) formulas read it by.",
    },
    {
      name: "kind",
      type: "string",
      required: true,
      description:
        "What it holds (`type` is taken in a row's items, where it names the component).",
      values: ["number", "money", "date", "text"],
    },
    {
      name: "label",
      type: "string",
      required: false,
      description: "The field's label; the name without it.",
    },
    {
      name: "value",
      type: "string",
      required: false,
      description:
        'The value: `"5.40"`, `"usd 10"`, `"2026-12-31"` or text; empty reads as nothing.',
    },
  ],
  examples: [
    {
      title: "An exchange rate the note's views convert with",
      block: [
        "```pad-input",
        'name = "usd_brl"',
        'label = "USD → BRL"',
        'kind = "number"',
        'value = "5.40"',
        "```",
      ].join("\n"),
    },
  ],
  parse: fromToml((table) => parseInputTable(table)),
  parseNested: (table, item) => parseInputTable(table, item),
};

const padProgressEntry: RegistryEntry<"pad-progress"> = {
  name: "pad-progress",
  version: 1,
  versions: [1],
  fence: "pad-progress",
  format: "toml",
  summary:
    "A goal as a bar: a current total over a search against a target, with both values and the percentage. Money keeps its currency. On a shared page only shared notes count.",
  nestable: true,
  fields: [
    {
      name: "label",
      type: "string",
      required: true,
      description: "What the goal is (`Emergency fund`).",
    },
    {
      name: "query",
      type: "string",
      required: true,
      description:
        "Search whose notes the current value is totalled over. Quote values containing `#`.",
    },
    {
      name: "current",
      type: "string",
      required: true,
      description:
        'A `Name = formula` line for how far along it is (`"Saved = sum(amount)"`), as `pad-total` takes it.',
    },
    {
      name: "target",
      type: "string",
      required: true,
      description:
        'The goal: a value (`"5000"`, `"brl 5000"`) or a formula over another search (`\'total("#budget", sum(limit))\'`), in the same currency as `current`.',
    },
    {
      name: "tz",
      type: "string",
      required: false,
      description:
        "IANA time zone relative dates in `query` are read in, for the owner and visitors alike.",
    },
  ],
  examples: [
    {
      title: "Savings against a target",
      block: [
        "```pad-progress",
        'label = "Emergency fund"',
        'query = "#savings"',
        'current = "Saved = sum(amount)"',
        'target = "brl 5000"',
        "```",
      ].join("\n"),
      sample_data: [
        { title: "December deposit", tags: ["savings", "amount:brl1200"] },
        { title: "January deposit", tags: ["savings", "amount:brl800"] },
      ],
    },
  ],
  parse: fromToml((table) => parseProgressTable(table)),
  parseNested: (table, item) => parseProgressTable(table, item),
};

const padHistoryEntry: RegistryEntry<"pad-history"> = {
  name: "pad-history",
  version: 1,
  versions: [1],
  fence: "pad-history",
  format: "toml",
  summary:
    "A table of how one property changed over a note's revisions (a price, a rent): each value with its date, change and author. On a shared page only a shared note's values show, without authors.",
  nestable: true,
  fields: [
    {
      name: "property",
      type: "string",
      required: true,
      description: "The property to trace (`rent` for tags such as `rent:brl2000`).",
    },
    {
      name: "from",
      type: "string",
      required: false,
      default: "this",
      description:
        "Whose history: `\"this\"` (the note holding the block), or another note's id or title. A recurring template's body is copied into the notes it makes, so put a block about a template on another page.",
    },
    {
      name: "date",
      type: "string",
      required: false,
      description:
        "A property that dates each change (`effective`); else, or where it is missing, the day the change was saved.",
    },
    {
      name: "since",
      type: "string",
      required: false,
      description:
        'The first day shown: `"YYYY-MM-DD"`, or `"this-week"`, `"this-month"`, `"last-month"`, `"this-year"`.',
    },
    {
      name: "until",
      type: "string",
      required: false,
      description: "The last day shown, as `since`; a range counts to its end.",
    },
    {
      name: "author",
      type: "string",
      required: false,
      description: "Only this author's changes (`\"schedule\"` for a recurring note's).",
    },
    {
      name: "order",
      type: "string",
      required: false,
      values: HISTORY_ORDERS,
      default: "desc",
      description: "Newest first (`desc`) or oldest first.",
    },
    {
      name: "limit",
      type: "integer",
      required: false,
      default: HISTORY_LIMITS.default,
      most: HISTORY_LIMITS.most,
      description: `Most rows shown (1–${HISTORY_LIMITS.most}).`,
    },
    {
      name: "tz",
      type: "string",
      required: false,
      description:
        "IANA time zone days are read in, for the owner and visitors alike; without it each reader's own.",
    },
    {
      name: "label",
      type: "string",
      required: false,
      description: "Heading of the table; the property's name without it.",
    },
  ],
  examples: [
    {
      title: "What the rent has been",
      block: [
        "```pad-history",
        'property = "rent"',
        'from = "Flat"',
        'date = "effective"',
        'label = "Rent"',
        "```",
      ].join("\n"),
      sample_data: [
        { title: "Flat", tags: ["rent:brl1800", "effective:2025-03-01"] },
        { title: "Flat", tags: ["rent:brl2000", "effective:2026-03-01"] },
      ],
    },
  ],
  parse: fromToml((table) => parseHistoryTable(table)),
  parseNested: (table, item) => parseHistoryTable(table, item),
};

const padChartEntry: RegistryEntry<"pad-chart"> = {
  name: "pad-chart",
  version: 1,
  versions: [1],
  fence: "pad-chart",
  format: "toml",
  summary:
    "Bars or a line over the groups of a total (`query` + `total` + `group`), or over how one property changed over a note's revisions (`property`): one chart for each currency, never converted, with the figures as a table too. On a shared page only shared notes count.",
  nestable: true,
  fields: [
    {
      name: "query",
      type: "string",
      required: false,
      description: "The search whose matches are totalled (with `total` and `group`).",
    },
    {
      name: "total",
      type: "string",
      required: false,
      description: "`Name = formula`, as `pad-total` reads it.",
    },
    {
      name: "group",
      type: "string",
      required: false,
      description:
        'What each bar or point stands for: a tag prefix (`"category:"`) or a month of a date property (`"month:date"`).',
    },
    {
      name: "property",
      type: "string",
      required: false,
      description:
        "Instead of `query`, `total` and `group`: the property whose history is charted (its latest 500 changes).",
    },
    {
      name: "from",
      type: "string",
      required: false,
      default: "this",
      description: "Whose history, as `pad-history`'s `from`.",
    },
    {
      name: "date",
      type: "string",
      required: false,
      description: "The property that dates each point of a history.",
    },
    {
      name: "since",
      type: "string",
      required: false,
      description: 'A history from this day or range on (`"2026-01-01"`, `"this-year"`).',
    },
    {
      name: "until",
      type: "string",
      required: false,
      description: "A history up to this day or range.",
    },
    {
      name: "kind",
      type: "string",
      required: false,
      values: CHART_KINDS,
      description: "`bar` unless said for a total, `line` for a history.",
    },
    {
      name: "tz",
      type: "string",
      required: false,
      description: "An IANA time zone for the dates the search or history reads.",
    },
    { name: "label", type: "string", required: false, description: "The chart's heading." },
  ],
  examples: [
    {
      title: "Spending by category",
      block:
        '```pad-chart\nquery = "#spent #date:this-month"\ntotal = "Spent = sum(amount)"\ngroup = "category:"\nlabel = "This month by category"\n```',
      sample_data: [
        {
          title: "Groceries",
          tags: ["spent", "category:food", "date:2026-12-03", "amount:brl120"],
        },
        {
          title: "Bus pass",
          tags: ["spent", "category:transport", "date:2026-12-04", "amount:brl80"],
        },
        { title: "Cinema", tags: ["spent", "category:fun", "date:2026-12-05", "amount:brl45"] },
      ],
    },
    {
      title: "A rent over time",
      block: '```pad-chart\nproperty = "rent"\nfrom = "Flat"\n```',
      sample_data: [
        { title: "Flat", tags: ["rent:brl1700"] },
        { title: "Flat", tags: ["rent:brl1800"] },
        { title: "Flat", tags: ["rent:brl2000"] },
      ],
    },
  ],
  parse: fromToml((table) => parseChartTable(table)),
  parseNested: (table, item) => parseChartTable(table, item),
};

const NESTABLE_BY_NAME: Record<
  NestableComponent["type"],
  RegistryEntry<NestableComponent["type"]>
> = {
  "pad-view": padViewEntry,
  "pad-stat": padStatEntry,
  "pad-total": padTotalEntry,
  "pad-progress": padProgressEntry,
  "pad-history": padHistoryEntry,
  "pad-chart": padChartEntry,
  "pad-input": padInputEntry,
};

function parseRowItems(raw: unknown): ParseOutcome<PadRowData> {
  const row = new Faults();
  if (raw !== undefined && !Array.isArray(raw))
    row.invalid("items", "an array of [[items]] tables");
  else if (!raw?.length) row.add({ kind: "emptyItems" });
  const items = (Array.isArray(raw) ? raw : []).flatMap((entry, i): NestableComponent[] => {
    const item = i + 1;
    const faults = new Faults(item);
    const read = (): NestableComponent | undefined => {
      if (!isObject(entry)) return faults.invalid("items", "a table");
      const itemType = nonEmptyString(entry["type"]);
      if (!itemType) return faults.missing("type");
      if (itemType === "pad-row") return faults.add({ kind: "nestedRow", item });
      const spec = Object.hasOwn(NESTABLE_BY_NAME, itemType)
        ? NESTABLE_BY_NAME[itemType as NestableComponent["type"]]
        : undefined;
      if (!spec?.parseNested) return faults.add({ kind: "unknownItemType", itemType, item });
      const data = faults.take(spec.parseNested(entry, item));
      return data && ({ type: spec.name, version: spec.version, data } as NestableComponent);
    };
    const component = read();
    row.take(faults.outcome(() => undefined));
    return component ? [component] : [];
  });
  return row.outcome(() => ({ items }));
}

const padRowEntry: RegistryEntry<"pad-row"> = {
  name: "pad-row",
  version: 1,
  versions: [1],
  fence: "pad-row",
  format: "toml",
  summary:
    "Places nested components side by side on wide screens and stacks them vertically on phones.",
  nestable: false,
  fields: [
    {
      name: "items",
      type: "table[]",
      required: true,
      description:
        'Array of component tables (`[[items]]`). Each item sets `type` (`"pad-stat"`, `"pad-total"`, `"pad-progress"`, `"pad-history"`, `"pad-chart"`, `"pad-view"` or `"pad-input"`, which puts several inputs on one line) plus that component\'s TOML fields. Cannot nest another `pad-row`.',
    },
  ],
  examples: [
    {
      title: "Metric cards side by side",
      block: [
        "```pad-row",
        "[[items]]",
        'type = "pad-stat"',
        'label = "Open tasks"',
        'query = "#launch #status:todo"',
        "",
        "[[items]]",
        'type = "pad-stat"',
        'label = "In progress"',
        'query = "#launch #status:doing"',
        "",
        "[[items]]",
        'type = "pad-stat"',
        'label = "Shipped"',
        'query = "#launch #status:done"',
        "```",
      ].join("\n"),
      sample_data: [
        { title: "Update pricing page", tags: ["launch", "status:todo"] },
        { title: "Fix the onboarding bug", tags: ["launch", "status:doing"] },
        { title: "Set up analytics", tags: ["launch", "status:done"] },
      ],
    },
  ],
  parse: fromToml((table) => parseRowItems(table["items"])),
};

/** One `[[field]]` of a form: its name becomes a property or a labelled line. */
function readFormField(raw: unknown, at: number, faults: Faults): FormField | undefined {
  const path = (key: string) => `field[${at}].${key}`;
  if (!isObject(raw)) return faults.invalid(`field[${at}]`, "a table");
  const given = typeof raw["name"] === "string" ? raw["name"].trim() : "";
  const name = FIELD_NAME.test(given)
    ? given
    : faults.invalid(path("name"), "lower case letters, digits, - and _, starting with a letter");
  const type =
    FORM_FIELD_TYPES.find((v) => v === raw["type"]) ??
    faults.invalid(path("type"), quoted(FORM_FIELD_TYPES));
  const label = faults.optional(raw, "label", undefined, path("label"));
  if (raw["required"] !== undefined && typeof raw["required"] !== "boolean")
    faults.invalid(path("required"), "true or false");
  const start = faults.optional(raw, "default", undefined, path("default"));
  let choices: string[] | undefined;
  let currency: string | undefined;
  // What depends on the type is only judged against one that reads.
  if (type) {
    if (start === "today" && type !== "date")
      faults.invalid(path("default"), '"today" only for a date');
    const list = raw["choices"];
    if (type === "choice") {
      if (isStringArray(list) && list.length > 0 && list.every((c) => CHOICE_VALUE.test(c)))
        choices = list;
      else faults.invalid(path("choices"), "an array of words without spaces or commas");
    } else if (list !== undefined) faults.invalid(path("choices"), 'only for type = "choice"');
    if (raw["currency"] !== undefined) {
      const code = typeof raw["currency"] === "string" ? raw["currency"].trim().toLowerCase() : "";
      if (type === "money" && currencyCodes.includes(code)) currency = code;
      else faults.invalid(path("currency"), 'a currency code such as "brl", for type = "money"');
    }
  }
  if (!name || !type) return undefined;
  return {
    name,
    label: label ?? name,
    type,
    required: raw["required"] === true,
    ...(start && { default: start }),
    ...(choices && { choices }),
    ...(currency && { currency }),
  };
}

/** Validates the TOML table of a `pad-form`. */
function parseFormTable(table: Record<string, unknown>): ParseOutcome<PadFormData> {
  const faults = new Faults();
  const into = faults.optional(table, "into", '"this", or a page\'s id or title') ?? "this";
  let tags: string[] = [];
  if (table["tags"] !== undefined) {
    if (isStringArray(table["tags"]))
      tags = normTags(table["tags"].map((tag) => tag.replace(/^#/, "")));
    else faults.invalid("tags", "an array of strings");
  }
  const raw = table["field"];
  const fields: FormField[] = [];
  let unread = false;
  if (raw === undefined) faults.missing("field");
  else if (!Array.isArray(raw) || raw.length === 0)
    faults.invalid("field", "an array of [[field]] tables");
  else
    for (const [at, entry] of raw.entries()) {
      const field = readFormField(entry, at, faults);
      if (!field) unread = true;
      else if (fields.some((f) => f.name === field.name))
        faults.invalid(`field[${at}].name`, "a name no other field has");
      else fields.push(field);
    }
  let title: string | undefined;
  if (table["title"] !== undefined) {
    const named = typeof table["title"] === "string" ? table["title"].trim() : "";
    const found = fields.find((f) => f.name === named);
    if (found?.type === "text" || found?.type === "long") title = named;
    // It may name a field that doesn't read, which is told already.
    else if (found || !(unread || fields.length === 0))
      faults.invalid("title", "the name of a text or long field");
  }
  const button = faults.optional(table, "button");
  return faults.outcome(() => ({
    into,
    tags,
    fields,
    ...(title && { title }),
    ...(button && { button }),
  }));
}

const padFormEntry: RegistryEntry<"pad-form"> = {
  name: "pad-form",
  version: 1,
  versions: [1],
  fence: "pad-form",
  format: "toml",
  summary:
    "A form that turns each submission into a note: `number`, `money`, `date`, `choice` and `email` answers become property tags (`amount:brl-42.50`), `text` and `long` answers go into the body as `**Label:** value` lines. The entry is an ordinary note, so views list and total it. Shows to people who can write; on a shared page it reads as a code block.",
  nestable: false,
  fields: [
    {
      name: "field",
      type: "table[]",
      required: true,
      keys: ["name", "label", "type", "required", "default", "choices", "currency"],
      description:
        'The questions, one `[[field]]` each: `name` (the property\'s name), `label`, `type` (`"text"`, `"long"`, `"number"`, `"money"`, `"date"`, `"choice"` or `"email"`), `required`, `default` (`"today"` for a date), `choices` (for a choice) and `currency` (a money answer without one is in it).',
    },
    {
      name: "into",
      type: "string",
      required: false,
      default: "this",
      description:
        'Where entries go: `"this"` (under the note holding the form), or a page\'s id or title.',
    },
    {
      name: "tags",
      type: "string[]",
      required: false,
      description: "Tags every entry gets.",
    },
    {
      name: "title",
      type: "string",
      required: false,
      description:
        "The name of the text or long field whose answer is the entry's title; without it the title is the entry's first line.",
    },
    {
      name: "button",
      type: "string",
      required: false,
      description: "The submit button's text (Add without it).",
    },
  ],
  examples: [
    {
      title: "Add a transaction",
      block: [
        "```pad-form",
        'into = "this"',
        'tags = ["transaction"]',
        'title = "description"',
        'button = "Add"',
        "",
        "[[field]]",
        'name = "description"',
        'label = "What"',
        'type = "text"',
        "required = true",
        "",
        "[[field]]",
        'name = "amount"',
        'label = "Amount"',
        'type = "money"',
        "required = true",
        "",
        "[[field]]",
        'name = "category"',
        'label = "Category"',
        'type = "choice"',
        'choices = ["food", "rent", "transport", "other"]',
        "```",
      ].join("\n"),
    },
  ],
  parse: fromToml((table) => parseFormTable(table)),
};

const REGISTRY: readonly RegistryEntry[] = [
  padViewEntry,
  padStatEntry,
  padTotalEntry,
  padProgressEntry,
  padHistoryEntry,
  padChartEntry,
  padFormEntry,
  padInputEntry,
  padRowEntry,
];

const BY_NAME = new Map<string, RegistryEntry>(REGISTRY.map((entry) => [entry.name, entry]));

/** Public documentation for every registered component, in registry order. */
export const COMPONENT_DOCS: readonly ComponentDoc[] = REGISTRY.map(
  ({ parse: _parse, parseNested: _parseNested, ...doc }) => doc,
);

/** The JSON catalog answered by `GET /api/components` and read by `pad components` and MCP. */
export const componentsCatalog = (): ComponentsCatalog => ({
  dialect_version: DIALECT_VERSION,
  format: "toml",
  rules: COMPONENT_RULES,
  components: COMPONENT_DOCS,
});

/** The catalog with one component alone, which every reader of the whole one can read. */
export const componentCatalog = (name: string): ComponentsCatalog | undefined => {
  const components = COMPONENT_DOCS.filter((doc) => doc.name === name);
  return components.length ? { ...componentsCatalog(), components } : undefined;
};

/** What each component is for, to choose one before reading its rules and fields. */
export const componentsIndex = ({ components }: ComponentsCatalog) => ({
  components: components.map(({ name, summary }) => ({ name, summary })),
});

/**
 * Parses a fenced code block if `lang` names a registered component at a supported fence version.
 * An unversioned fence uses the component's latest default format; an explicit newer/malformed
 * version or unknown component answers `{ status: "unknown" }` so it renders as a code block.
 */
export function parseComponentBlock(
  lang: string | undefined,
  meta: string | undefined,
  code: string,
): ComponentBlockResult {
  if (!lang) return { status: "unknown" };
  const entry = BY_NAME.get(lang);
  if (!entry) return { status: "unknown" };
  const explicitVersion = meta?.trim() ? embedVersion(meta) : undefined;
  if (
    explicitVersion !== undefined &&
    (Number.isNaN(explicitVersion) || !entry.versions.includes(explicitVersion))
  )
    return { status: "unknown" };
  const parsed = entry.parse(code, explicitVersion);
  if (!parsed.ok)
    return { status: "error", name: entry.name, version: parsed.version, errors: parsed.errors };
  return {
    status: "ok",
    component: { type: entry.name, version: parsed.version, data: parsed.data } as ParsedComponent,
  };
}

const FENCE_OPEN = /^(\s*)(`{3,}|~{3,})(.*)$/;

export type FencedBlock = {
  lang: string;
  meta: string | undefined;
  code: string;
  startLine: number;
};

/** Every closed or unclosed fenced code block of a markdown body, with its info string and source. */
export function fencedBlocks(body: string): FencedBlock[] {
  const lines = body.split("\n");
  const blocks: FencedBlock[] = [];
  let open: {
    fence: string;
    indent: number;
    lang: string;
    meta: string | undefined;
    startLine: number;
    content: string[];
  } | null = null;

  const flush = () => {
    if (open)
      blocks.push({
        lang: open.lang,
        meta: open.meta,
        code: open.content.join("\n"),
        startLine: open.startLine,
      });
    open = null;
  };

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i]!;
    if (open) {
      const close = /^\s*(`{3,}|~{3,})\s*$/.exec(raw)?.[1];
      if (close && close[0] === open.fence[0] && close.length >= open.fence.length) {
        flush();
      } else {
        let trim = 0;
        while (trim < open.indent && raw[trim] === " ") trim++;
        open.content.push(raw.slice(trim));
      }
      continue;
    }
    const m = FENCE_OPEN.exec(raw);
    if (!m) continue;
    const [, indent = "", fence = "", info = ""] = m;
    // CommonMark: backtick fence info strings may not contain backticks.
    if (fence[0] === "`" && info.includes("`")) continue;
    const trimmed = info.trim();
    const space = trimmed.search(/\s/);
    const lang = space === -1 ? trimmed : trimmed.slice(0, space);
    const meta = space === -1 ? undefined : trimmed.slice(space).trim() || undefined;
    open = { fence, indent: indent.length, lang, meta, startLine: i + 1, content: [] };
  }
  flush();
  return blocks;
}

/** The registered components a note body holds, in order; blocks that fail to parse are left out. */
export const componentsInBody = (body: string): ParsedComponent[] =>
  fencedBlocks(body).flatMap((block) => {
    const parsed = parseComponentBlock(block.lang, block.meta, block.code);
    return parsed.status === "ok" ? [parsed.component] : [];
  });

/**
 * The text a shared note is read as, with its forms and inputs back in their places: a visitor is
 * shown neither, and whoever wrote them is. The server hides them in the order they are written,
 * among the blocks that don't read, which stay hidden.
 */
export function withOwnBlocks(shared: string, body: string): string {
  const hidden = fencedBlocks(body).flatMap(({ lang, meta, code }) => {
    if (!BY_NAME.has(lang)) return [];
    const parsed = parseComponentBlock(lang, meta, code);
    if (parsed.status !== "ok") return [null];
    if (parsed.component.type !== "pad-form" && parsed.component.type !== "pad-input") return [];
    return [["```" + lang, code, "```"].join("\n")];
  });
  const place = ["```" + SHARED_FENCE, placeholderText({ kind: "hidden" }), "```"].join("\n");
  return shared.replaceAll(place, (kept) => hidden.shift() ?? kept);
}

/** The forms a note body holds, in order. */
export const formsInBody = (body: string): PadFormData[] =>
  componentsInBody(body).flatMap((c) => (c.type === "pad-form" ? [c.data] : []));

/** The input as a line of a view's `inputs`. */
export const inputLine = ({ name, label, type, value }: InputDef) =>
  `${name} | ${label} | ${type} | ${value}`;

/** Flattens nested components (inside `pad-row`) into the leaves that read notes (not forms), in document order. */
export function leafComponents(components: readonly ParsedComponent[]): ShowingComponent[] {
  return components.flatMap((c): ShowingComponent[] =>
    c.type === "pad-row"
      ? c.data.items.filter((i): i is ShowingComponent => i.type !== "pad-input")
      : c.type === "pad-form" || c.type === "pad-input"
        ? []
        : [c],
  );
}

/**
 * The `pad-input` values of a note body's components, in order: the first of a name wins, so a
 * view and a total of the note read the same one.
 */
export const inputsIn = (components: readonly ParsedComponent[]): PadInputData[] => {
  const seen = new Set<string>();
  const all = components.flatMap((c) => (c.type === "pad-row" ? c.data.items : [c]));
  return all.flatMap((c) => {
    if (c.type !== "pad-input" || seen.has(c.data.name)) return [];
    seen.add(c.data.name);
    return [c.data];
  });
};

/** Every `pad-view` data entry in a list of parsed components (top-level or inside `pad-row`). */
export const viewsIn = (components: readonly ParsedComponent[]): PadViewData[] =>
  leafComponents(components).flatMap((c) => (c.type === "pad-view" ? [c.data] : []));

/** Every distinct `pad-stat` search query in a list of parsed components, in order of first use. */
export const statQueriesIn = (components: readonly ParsedComponent[]): string[] => [
  ...new Set(
    leafComponents(components).flatMap((c) => (c.type === "pad-stat" ? [c.data.query] : [])),
  ),
];

/** Renders the component registry as markdown (for `/llms.txt` and `pad components`). */
export function formatComponentsMarkdown(catalog: ComponentsCatalog = componentsCatalog()): string {
  const sections = catalog.components.map((c) => {
    const fields = c.fields
      .map((f) => {
        const req = f.required ? "required" : "optional";
        const vals = f.values ? ` (${f.values.join(" | ")})` : "";
        const def = f.default !== undefined ? `, default ${String(f.default)}` : "";
        return `- \`${f.name}\` (${f.type}, ${req}${def})${vals}: ${f.description}`;
      })
      .join("\n");
    const examples = c.examples
      .map((ex) => {
        const sample = ex.sample_data?.length
          ? `\nSample notes: ${ex.sample_data.map((n) => `"${n.title}" (${n.tags.map((t) => `#${t}`).join(" ")})`).join("; ")}.`
          : "";
        return `${ex.title}:\n${ex.block}${sample}`;
      })
      .join("\n\n");
    return `### \`${c.fence}\`\n${c.summary}\n\nFields:\n${fields}\n\nExamples:\n${examples}`;
  });
  return [...catalog.rules.map((r) => `- ${r}`), "", ...sections].join("\n");
}
