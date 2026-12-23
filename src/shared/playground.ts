// Trying out a note's text and a search on sample notes, as `POST /api/playground` takes and
// answers them to every client. Nothing of it is stored, and no account's notes are read.
import type { ComponentName } from "./components";
import type { SharedNote } from "./domain";
import { formatResult, type TotalsAnswer } from "./formula";

/** What keeps one run small: each builds a database of its own. */
export const PLAYGROUND_LIMITS = { notes: 50, components: 20, characters: 50_000 } as const;

export type SampleNote = {
  readonly title: string;
  readonly tags?: readonly string[] | undefined;
  readonly body?: string | undefined;
  /** The title of a note before it, to put it under. */
  readonly parent?: string | undefined;
};

export type PlaygroundInput = {
  /** The text of a note to show, with its component blocks. */
  readonly body?: string | undefined;
  /** A search to run on its own. */
  readonly query?: string | undefined;
  /** The notes both read. A title that comes again is the same note, changed a month later. */
  readonly notes?: readonly SampleNote[] | undefined;
  /** The day it runs as if it were (`YYYY-MM-DD`), for searches such as `#due<today`. */
  readonly today?: string | undefined;
};

/** The limit a run goes over, if any; `components` counts them once the text is known to be small. */
export const overLimit = (input: PlaygroundInput, components: () => number) => {
  const counts = [
    ["characters", () => JSON.stringify(input).length],
    ["notes", () => input.notes?.length ?? 0],
    ["components", components],
  ] as const;
  return counts.find(([what, count]) => count() > PLAYGROUND_LIMITS[what])?.[0] ?? null;
};

export type PlaygroundProblem = {
  readonly component: ComponentName;
  /** Where in the text: the line at fault, or the one its block starts on. */
  readonly line: number;
  readonly reason: string;
};

export type PlaygroundResult = {
  /** The sample notes the search finds, in a list's order; null without a search. */
  readonly found: readonly { readonly title: string; readonly tags: readonly string[] }[] | null;
  /** The note as a shared one is read; null without a text. */
  readonly note: SharedNote | null;
  readonly problems: readonly PlaygroundProblem[];
};

/** `Groceries #spent #amount:brl120`: a title and its tags, as a terminal takes a sample note. */
export const readSample = (text: string): SampleNote => {
  const words = text.split(/\s+/).filter(Boolean);
  return {
    title: words.filter((word) => !word.startsWith("#")).join(" "),
    tags: words.flatMap((word) => (word.startsWith("#") ? [word.slice(1)] : [])),
  };
};

const figures = (rows: TotalsAnswer["totals"]) =>
  rows.map((t) => [t.name, formatResult(t.value)].filter(Boolean).join(": ")).join("  ·  ");

const totalsText = (answer: TotalsAnswer | null | undefined) => {
  if (!answer) return "(nothing)";
  return [
    figures(answer.totals),
    ...answer.groups.map((g) => `  ${g.key ?? "(none)"}  ${figures(g.totals)}`),
  ]
    .filter(Boolean)
    .join("\n");
};

const rowsText = (rows: readonly { value: string | null; date: string }[] | null | undefined) =>
  rows?.map((row) => `  ${row.date}  ${row.value ?? "—"}`).join("\n") || "(nothing)";

const titles = (notes: readonly { title: string }[]) =>
  notes.map((n) => `  ${n.title}`).join("\n") || "  (no notes)";

/** What each block shows, in the text's order. */
const blocksText = (note: SharedNote) =>
  [
    ...note.embeds.map((e) => ({
      ref: e.ref,
      text: [`pad-view:`, titles(e.notes), ...(e.totals ? [totalsText(e.totals)] : [])].join("\n"),
    })),
    ...note.stats.map((s) => ({ ref: s.ref, text: `pad-stat ${s.label}: ${s.count}` })),
    ...(note.totals ?? []).map((t) => ({
      ref: t.ref,
      text: `${["pad-total", t.label].filter(Boolean).join(" ")}\n${totalsText(t.answer)}`,
    })),
    ...(note.progress ?? []).map((p) => ({
      ref: p.ref,
      text: `pad-progress ${p.label}\n${totalsText(p.answer)}`,
    })),
    ...(note.histories ?? []).map((h) => ({
      ref: h.ref,
      text: `${["pad-history", h.label].filter(Boolean).join(" ")}\n${rowsText(h.rows)}`,
    })),
    ...(note.charts ?? []).map((c) => ({
      ref: c.ref,
      text: `${["pad-chart", c.label].filter(Boolean).join(" ")}\n${c.rows === undefined ? totalsText(c.answer) : rowsText(c.rows)}`,
    })),
  ]
    .toSorted((a, b) => a.ref - b.ref)
    .map((block) => block.text);

/** A run as a terminal shows it: what the search finds, then each block, then what is wrong. */
export const formatPlayground = ({ found, note, problems }: PlaygroundResult) =>
  [
    ...(found ? [`found ${found.length}:\n${titles(found)}`] : []),
    ...(note ? blocksText(note) : []),
    ...problems.map((p) => `line ${p.line}, ${p.component}: ${p.reason}`),
  ].join("\n\n") || "(no component in the text)";
