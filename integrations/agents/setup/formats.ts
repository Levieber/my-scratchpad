// How setting up an agent edits each kind of file an agent keeps its configuration in: JSON, TOML and a
// Markdown instructions file. Each takes a file's text (undefined when it doesn't exist) and gives
// the text with our part added or removed, leaving everything else as the person wrote it. Pure,
// so they are tested without a real HOME; engine.ts does the reading and writing.
import { isObject } from "@/modules/views/domain/layouts";
import { readToml } from "@/shared/domain/toml";

/** Text with our part removed; "" means nothing of the person's is left, so the file can go. */
export type Format<Op> = {
  name: "json" | "toml" | "markdown";
  has: (text: string, ops: readonly Op[]) => boolean;
  add: (text: string | undefined, ops: readonly Op[]) => string;
  remove: (text: string, ops: readonly Op[]) => string;
};

/**
 * How one thing we write stands in a file: as we would write it, in another way, not there, or in a
 * file we can't read.
 */
export type State = "same" | "differs" | "missing" | "unreadable";

/** Why an agent was skipped: something the person does themselves, which the message says. */
export class Refused extends Error {}

const tidy = (text: string) => (text.trim() === "" ? "" : text.trimEnd() + "\n");
const escapePattern = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A block of ours between two marker lines, wherever it is in the file. */
const marked = (start: string, end: string) => {
  const pattern = new RegExp(`\\n*${escapePattern(start)}[\\s\\S]*?${escapePattern(end)}\\n?`, "g");
  return {
    has: (text: string) => text.includes(start),
    /** The block as it stands, markers included. */
    find: (text: string) => text.match(pattern)?.[0].trim(),
    strip: (text: string) => text.replace(pattern, "\n"),
    wrap: (body: string) => `${start}\n${body.trim()}\n${end}\n`,
  };
};

// ── JSON ─────────────────────────────────────────────────────────────────────────────────────────

type Json = Record<string, unknown>;

const lookup = (doc: unknown, path: readonly string[]) =>
  path.reduce<unknown>((here, key) => (isObject(here) ? here[key] : undefined), doc);

/** One thing we own in a JSON document. */
export type JsonOp = {
  has: (doc: Json) => boolean;
  add: (doc: Json) => void;
  remove: (doc: Json) => void;
};

/** `value` at `path`; removing it also removes the objects it leaves empty on the way up. */
export const atPath = (path: readonly string[], value: unknown): JsonOp => {
  const parents = (doc: Json, create: boolean) => {
    const chain: Json[] = [doc];
    for (const key of path.slice(0, -1)) {
      const here = chain.at(-1) as Json;
      if (!isObject(here[key])) {
        if (!create) return undefined;
        here[key] = {};
      }
      chain.push(here[key] as Json);
    }
    return chain;
  };
  const last = path.at(-1) as string;
  return {
    has: (doc) => lookup(doc, path) !== undefined,
    add: (doc) => {
      (parents(doc, true) as Json[]).at(-1)![last] = structuredClone(value);
    },
    remove: (doc) => {
      const chain = parents(doc, false);
      if (!chain || chain.at(-1)![last] === undefined) return;
      delete chain.at(-1)![last];
      for (let i = chain.length - 1; i > 0; i--) {
        if (Object.keys(chain[i]!).length > 0) break;
        delete chain[i - 1]![path[i - 1]!];
      }
    },
  };
};

/** `values` in the list at `path`, beside the person's own; those already there stay in place. */
export const inList = (path: readonly string[], values: readonly string[]): JsonOp => {
  const listed = (doc: Json) => {
    const list = lookup(doc, path) ?? [];
    if (!Array.isArray(list)) throw new Refused(`has a \`${path.join(".")}\` that isn't a list`);
    return list as unknown[];
  };
  const isOurs = (item: unknown) => values.includes(item as string);
  return {
    has: (doc) => listed(doc).some(isOurs),
    add: (doc) => {
      const list = listed(doc);
      atPath(path, [...list, ...values.filter((v) => !list.includes(v))]).add(doc);
    },
    remove: (doc) => {
      const list = listed(doc);
      const kept = list.filter((item) => !isOurs(item));
      if (kept.length === list.length) return;
      const op = atPath(path, kept);
      if (kept.length) op.add(doc);
      else op.remove(doc);
    },
  };
};

/** Takes `value` away from `path`, where an earlier install put it; any other value is the person's. */
export const retiredAt = (path: readonly string[], value: string): JsonOp => {
  const { remove } = atPath(path, value);
  const held = (doc: Json) => lookup(doc, path) === value;
  const drop = (doc: Json) => {
    if (held(doc)) remove(doc);
  };
  return { has: held, add: drop, remove: drop };
};

// The person's indentation, so a file they format their own way stays readable.
const indentOf = (text: string | undefined) => /\n([ \t]+)"/.exec(text ?? "")?.[1] ?? "  ";

const parseJson = (text: string): Json => {
  let doc: unknown;
  try {
    doc = JSON.parse(text);
  } catch {
    throw new Refused("isn't plain JSON (comments?)");
  }
  if (!isObject(doc)) throw new Refused("isn't a JSON object");
  return doc;
};

export const json: Format<JsonOp> = {
  name: "json",
  has: (text, ops) => {
    const doc = parseJson(text);
    return ops.some((op) => op.has(doc));
  },
  add: (text, ops) => {
    const doc = text === undefined || text.trim() === "" ? {} : parseJson(text);
    for (const op of ops) op.add(doc);
    return JSON.stringify(doc, null, indentOf(text)) + "\n";
  },
  remove: (text, ops) => {
    const doc = parseJson(text);
    for (const op of ops) op.remove(doc);
    return Object.keys(doc).length ? JSON.stringify(doc, null, indentOf(text)) + "\n" : "";
  },
};

// ── TOML ─────────────────────────────────────────────────────────────────────────────────────────

/** The table of the variables Codex gives its shell, which the person may add theirs to. */
export const VARIABLES = ["shell_environment_policy", "set"] as const;

/** Keys we own in one table, e.g. `[mcp_servers.scratchpad]`. */
export type TomlOp = { table: readonly string[]; values: Record<string, string | string[]> };

// TOML can't open a table twice, so our tables go in one marked block at the end, and keys for a
// table the person already has go under its header, each line marked.
const BLOCK = marked("# scratchpad:start", "# scratchpad:end");
const MARK = " # scratchpad";
// Anchored at the line's end, as `has` reads it: a line of the person's merely mentioning
// ` # scratchpad` is theirs.
const MARKED = new RegExp(`^.*${MARK}$\\n?`, "gm");

const tomlValue = (value: string | string[]) =>
  Array.isArray(value)
    ? `[${value.map((v) => JSON.stringify(v)).join(", ")}]`
    : JSON.stringify(value);

const header = (table: readonly string[]) => `[${table.join(".")}]`;

const parseToml = (text: string, problem = "isn't TOML that can be read"): unknown => {
  try {
    return readToml(text);
  } catch {
    throw new Refused(problem);
  }
};

/** Only our keys: Codex keeps the tools the person always allows in the server's table. */
const holds = (doc: unknown, { table, values }: TomlOp) =>
  Object.entries(values).every(([key, value]) =>
    Bun.deepEquals(lookup(doc, [...table, key]), value),
  );

// A table with the comments above it.
const SECTIONS = /^(?<!^#.*\n)(?=(?:#.*\n)*[ \t]*\[)/m;
const HEADER = /^[ \t]*\[+\s*(.+?)\s*\]+[ \t]*(?:#.*)?$/m;

/**
 * What isn't ours in our block. Codex writes its file whole and puts a table it adds beside its
 * like, so another MCP server lands between our markers; and a variable the person adds to a table
 * of ours has nowhere else to go, since TOML can't open one twice. `under` is what is in a table
 * below one of ours, such as the tools always allowed: it goes when ours does.
 */
const othersIn = (text: string, ops: readonly TomlOp[]) => {
  const block = BLOCK.find(text)?.split("\n").slice(1, -1).join("\n") ?? "";
  const others: string[] = [];
  const under: string[] = [];
  for (const section of block.split(SECTIONS)) {
    const table = HEADER.exec(section)?.[1] ?? "";
    const names = ops.map((op) => op.table.join("."));
    if (names.some((name) => table.startsWith(`${name}.`))) under.push(section.trim());
    else if (!names.includes(table)) others.push(section.trim());
    else if (table === VARIABLES.join(".")) {
      const theirs = section.split("\n").filter((line) => /^\s*(?!PAD_)[^\s#[]/.test(line));
      if (theirs.length) others.push([`[${table}]`, ...theirs].join("\n"));
    }
  }
  return { others: others.filter(Boolean), under };
};

/** The text without what is ours: what others put in our block goes after the rest. */
const stripToml = (text: string, ops: readonly TomlOp[]) => {
  const { others } = othersIn(text, ops);
  const rest = BLOCK.strip(text).replace(MARKED, "");
  return others.length ? [tidy(rest), ...others.map(tidy)].filter(Boolean).join("\n") : rest;
};

export const toml: Format<TomlOp> = {
  name: "toml",
  has: (text) => BLOCK.has(text) || text.split("\n").some((line) => line.endsWith(MARK)),
  add: (text, ops) => {
    const lines = tidy(stripToml(text ?? "", ops)).split("\n");
    const tables: string[] = [];
    for (const op of ops) {
      const entries = Object.entries(op.values).map(([k, v]) => `${k} = ${tomlValue(v)}`);
      const at = lines.findIndex((line) => line.trim() === header(op.table));
      if (at >= 0) lines.splice(at + 1, 0, ...entries.map((e) => e + MARK));
      else tables.push([header(op.table), ...entries].join("\n"));
    }
    const rest = tidy(lines.join("\n"));
    tables.push(...othersIn(text ?? "", ops).under);
    const block = tables.length ? BLOCK.wrap(tables.join("\n\n")) : "";
    const next = rest && block ? `${rest}\n${block}` : rest + block;
    // A table of the person's that TOML reads differently (an inline `set = {…}`) shows up here.
    const doc = parseToml(next, "couldn't take our tables without breaking it");
    for (const op of ops)
      if (!holds(doc, op))
        throw new Refused(`already sets ${header(op.table)} in a way we can't add to`);
    return next;
  },
  remove: (text, ops) => tidy(stripToml(text, ops)),
};

// ── Markdown ─────────────────────────────────────────────────────────────────────────────────────

/** The instructions block, markers included (`<!-- scratchpad:start -->` … `end -->`). */
export type MarkdownOp = { block: string };

const MD_BLOCK = marked("<!-- scratchpad:start -->", "<!-- scratchpad:end -->");

export const markdown: Format<MarkdownOp> = {
  name: "markdown",
  has: MD_BLOCK.has,
  add: (text, ops) => {
    const rest = tidy(MD_BLOCK.strip(text ?? ""));
    const blocks = ops.map((op) => op.block.trim() + "\n").join("\n");
    return rest ? `${rest}\n${blocks}` : blocks;
  },
  remove: (text) => tidy(MD_BLOCK.strip(text)),
};

// ── Edits ────────────────────────────────────────────────────────────────────────────────────────

/** One thing an adapter puts in one file; engine.ts groups them by file. */
export type Edit = { path: string; format: Format<never>; op: unknown };

/** An edit whose place in the file can be told apart, so `pad agent list` can say how it stands. */
export type Entry = Edit & { state: (text: string) => State };

const compared = (found: unknown, same: boolean): State =>
  found === undefined ? "missing" : same ? "same" : "differs";

export const jsonEdit = (path: string, op: JsonOp): Edit => ({ path, format: json, op });
export const jsonAt = (
  path: string,
  keys: readonly string[],
  value: unknown,
  isSame: (found: unknown) => boolean = (found) => Bun.deepEquals(found, value),
): Entry => ({
  ...jsonEdit(path, atPath(keys, value)),
  state: (text) => {
    const found = lookup(parseJson(text), keys);
    return compared(found, isSame(found));
  },
});
export const tomlIn = (path: string, table: readonly string[], values: TomlOp["values"]): Entry => {
  const op = { table, values } satisfies TomlOp;
  return {
    path,
    format: toml,
    op,
    state: (text) => {
      const doc = parseToml(text);
      return compared(lookup(doc, table), holds(doc, op));
    },
  };
};
export const markdownBlock = (path: string, block: string): Entry => ({
  path,
  format: markdown,
  op: { block } satisfies MarkdownOp,
  state: (text) => {
    const found = MD_BLOCK.find(text);
    return compared(found, found === block.trim());
  },
});
