import { queryProblems } from "@/modules/search/domain/query-problems";
import { isObject } from "@/modules/views/domain/layouts";
import { among } from "@/shared/domain/closest";
import type { Problem, ProblemCode } from "@/shared/domain/problems";
import { parseToml } from "@/shared/domain/toml";

// Everything wrong with the component blocks of a note's text: what stops one from showing, and
// what is ignored in one that shows. A field or a name the registry doesn't have is found by the
// registry's own lists, so it can't be told wrong about a new one.
import { blockError } from "./authoring-errors";
import {
  COMPONENT_DOCS,
  type ComponentDoc,
  type ComponentError,
  type ComponentFieldSpec,
  parseComponentBlock,
} from "./components";
import { type Fence, fencesIn } from "./fences";
import { SHARED_FENCE } from "./shared-placeholders";

const DOCS = new Map<string, ComponentDoc>(COMPONENT_DOCS.map((doc) => [doc.name, doc]));
const NAMES = COMPONENT_DOCS.map((doc) => doc.name);
const NESTABLE = COMPONENT_DOCS.filter((doc) => doc.nestable).map((doc) => doc.name);

const CODES: Record<ComponentError["kind"], ProblemCode> = {
  toml: "blockSyntax",
  missingField: "fieldMissing",
  missingOneOf: "fieldMissing",
  invalidField: "fieldInvalid",
  emptyItems: "fieldMissing",
  nestedRow: "componentNested",
  unknownItemType: "componentUnknown",
};

const fieldOf = (error: ComponentError) => {
  if (error.kind === "missingOneOf") return error.fields[0];
  if (error.kind === "emptyItems") return "items";
  if (error.kind === "nestedRow" || error.kind === "unknownItemType") return "type";
  return error.kind === "toml" ? undefined : error.field;
};

const acceptedBy = (error: ComponentError, doc: ComponentDoc) => {
  if (error.kind === "missingOneOf") return { accepted: error.fields };
  if (error.kind === "nestedRow") return { accepted: NESTABLE };
  if (error.kind === "unknownItemType") {
    const { hint: _hint, ...names } = among(error.itemType, error.accepted);
    return names;
  }
  if (error.kind !== "invalidField" || error.item !== undefined) return {};
  const values = doc.fields.find((field) => field.name === error.field)?.values;
  return values ? { accepted: values } : {};
};

/** What stops a block from showing, in the words the app uses. */
const refusal = (error: ComponentError, doc: ComponentDoc): Problem => {
  const field = fieldOf(error);
  return {
    code: CODES[error.kind],
    message: blockError(error),
    ...(field && { field }),
    ...("item" in error && error.item !== undefined && { item: error.item }),
    ...acceptedBy(error, doc),
  };
};

type Table = Record<string, unknown>;

/** The fields of `table` that `known` doesn't have. */
const unknownFields = (table: Table, known: readonly string[], of: string, path = ""): Problem[] =>
  Object.keys(table)
    .filter((key) => !known.includes(key))
    .map((key) => {
      const { hint, ...names } = among(key, known);
      return {
        code: "fieldUnknown",
        field: path + key,
        message: `${of} has no field "${path}${key}", so it is ignored. ${hint}`,
        ...names,
      };
    });

/** The tables a field holds, each with its path: the entries of an array, or of a table by name. */
const entriesOf = (field: string, value: unknown) =>
  (Array.isArray(value)
    ? value.map((entry, i) => [`${field}[${i}].`, entry] as const)
    : isObject(value)
      ? Object.entries(value).map(([key, entry]) => [`${field}.${key}.`, entry] as const)
      : []
  ).flatMap(([path, entry]) => (isObject(entry) ? [{ path, entry }] : []));

/** A value that reads but isn't one the field has, or is over its most. */
const unused = ({ name, values, most }: ComponentFieldSpec, value: unknown): Problem[] => {
  if (values && typeof value === "string" && !values.includes(value.trim().toLowerCase())) {
    const { hint, ...names } = among(value, values);
    const message = `"${value}" isn't a ${name}. ${hint}`;
    return [{ code: "fieldIgnored", field: name, message, ...names }];
  }
  // Its place in the search is of no use in a text, which has the line.
  if (name === "query" && typeof value === "string")
    return queryProblems(value).map(({ code, message, suggestion }) => ({
      code,
      message,
      field: name,
      ...(suggestion && { suggestion }),
    }));
  if (most !== undefined && typeof value === "number" && value > most)
    return [
      { code: "fieldIgnored", field: name, message: `"${name}" is ${most} at most, not ${value}.` },
    ];
  return [];
};

/** What a component's table holds that is read as nothing, inside its own tables too. */
function ignoredIn(table: Table, doc: ComponentDoc, item?: number): Problem[] {
  const nested = item === undefined ? [] : ["type"];
  const known = [...doc.fields.map((field) => field.name), ...nested];
  const found = [
    ...unknownFields(table, known, doc.name),
    ...doc.fields.flatMap((field) => [
      ...unused(field, table[field.name]),
      ...(field.keys
        ? entriesOf(field.name, table[field.name]).flatMap(({ path, entry }) =>
            unknownFields(entry, field.keys!, doc.name, path),
          )
        : []),
    ]),
  ];
  return item === undefined ? found : found.map((problem) => ({ ...problem, item }));
}

/** The same in each of a row's components, which have the fields of their own kind. */
const ignoredInItems = (table: Table) =>
  (Array.isArray(table["items"]) ? table["items"] : []).flatMap((entry, i) => {
    const doc = isObject(entry) ? DOCS.get(String(entry["type"])) : undefined;
    return doc?.nestable ? ignoredIn(entry as Table, doc, i + 1) : [];
  });

/** Every problem of one block, in the order its lines are read. */
function problemsOf({ lang, meta, code }: Fence): (Problem & { at: number })[] {
  if (!lang.startsWith("pad-") || lang === SHARED_FENCE) return [];
  const doc = DOCS.get(lang);
  if (!doc) {
    const { hint, ...names } = among(lang, NAMES);
    const message = `There is no component "${lang}", so the block shows as code. ${hint}`;
    return [{ code: "componentUnknown", message, ...names, at: 0 }];
  }
  const parsed = parseComponentBlock(lang, meta, code);
  if (parsed.status === "unknown") {
    const accepted = doc.versions.map((version) => `v${version}`);
    const message = `"${meta}" isn't a version of ${lang}, so the block shows as code. There are: ${accepted.join(", ")}.`;
    return [{ code: "componentVersion", message, accepted, at: 0 }];
  }
  const errors = parsed.status === "error" ? parsed.errors : [];
  const table = parseToml(code);
  const lines = linesOf(code);
  const refused = errors.map((error) => ({
    ...refusal(error, doc),
    at: error.kind === "toml" ? (error.line ?? 0) : 0,
  }));
  const refusedFields = new Set(refused.map(({ field, item }) => `${item ?? ""} ${field}`));
  const ignored = table.ok
    ? [...ignoredIn(table.value, doc), ...(lang === "pad-row" ? ignoredInItems(table.value) : [])]
        // Refused already, which says more.
        .filter(({ field, item }) => !refusedFields.has(`${item ?? ""} ${field}`))
    : [];
  return [...refused, ...ignored.map((problem) => ({ ...problem, at: 0 }))]
    .map((problem) => ({ ...problem, at: problem.at || lineOf(problem, lines) }))
    .toSorted((a, b) => a.at - b.at);
}

/** Where each field of a block is written, from 1, by its path; a row's by its item before it. */
function linesOf(code: string): ReadonlyMap<string, number> {
  const found = new Map<string, number>();
  const counts = new Map<string, number>();
  let table = "";
  const note = (path: string, line: number) => {
    if (!found.has(path)) found.set(path, line);
  };
  code.split("\n").forEach((text, i) => {
    const line = i + 1;
    const array = /^\s*\[\[\s*([^\]]+?)\s*\]\]/.exec(text)?.[1];
    const single = array ? undefined : /^\s*\[\s*([^\]]+?)\s*\]/.exec(text)?.[1];
    if (array ?? single) {
      // `[[items.highlight]]` is in the item before it.
      const inItem = /^items\.(.+)$/.exec(array ?? single!)?.[1];
      const item = inItem ? `${counts.get("items") ?? 0}:` : "";
      const name = item + (inItem ?? array ?? single!).replaceAll(/["']/g, "");
      if (array === "items") {
        const at = (counts.get("items") ?? 0) + 1;
        counts.set("items", at);
        table = `${at}:`;
      } else if (array) {
        const at = counts.get(name) ?? 0;
        counts.set(name, at + 1);
        note(name, line);
        table = `${name}[${at}]`;
      } else table = name;
      note(table, line);
      if (!table.endsWith(":")) table += ".";
      return;
    }
    const key = /^\s*["']?([^"'=\s]+)["']?\s*=/.exec(text)?.[1];
    if (key) note(table + key, line);
  });
  return found;
}

/** The line of a problem's field, or of the nearest thing holding it: its table, its item, the fence. */
function lineOf({ field = "", item }: Problem, lines: ReadonlyMap<string, number>): number {
  const start = item === undefined ? "" : `${item}:`;
  let path = field;
  while (path) {
    const line = lines.get(start + path);
    if (line !== undefined) return line;
    path = path.replace(/(^|\.)[^.[]*$|\[\d+\]$/, "");
  }
  return lines.get(start) ?? 0;
}

/** Everything wrong with the component blocks of a note's text, in its order. */
export const componentProblems = (body: string): Problem[] =>
  fencesIn(body.split("\n")).flatMap((block) =>
    problemsOf(block).map(({ at, ...problem }) => ({
      ...problem,
      component: block.lang,
      line: block.from + 1 + at,
    })),
  );
