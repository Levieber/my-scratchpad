// A long note read in parts: its outline, and one section or range of lines. The server answers
// both, so a section has the same name and the same end in every client.
import { parseMarkdown } from "@tanstack/markdown/parser";
import * as Schema from "effect/Schema";

import { tabsAsSpaces } from "@/modules/notes/domain/checklist";
import { Note } from "@/shared/domain/domain";
import { type Ruled, ruled } from "@/shared/domain/rules";

/** Most sections one outline lists: past it, the deepest are left out first, then the last ones. */
export const MAX_OUTLINE_SECTIONS = 100;

/** Most characters of a section's name, or a paragraph written as a heading would fill the outline. */
const MAX_NAME = 120;

export const Section = Schema.Struct({
  /** What `section` takes to read it; no other section of the note has it. */
  name: Schema.String,
  level: Schema.Finite,
  /** Counted from 1, the heading's line and the last one before the next section of its level. */
  from_line: Schema.Finite,
  to_line: Schema.Finite,
  chars: Schema.Finite,
});
export type Section = typeof Section.Type;

const { body: _body, ...withoutBody } = Note.fields;

/** `GET /api/notes/:id/outline`: the note with its sections in place of its text. */
export const NoteOutline = Schema.Struct({
  ...withoutBody,
  lines: Schema.Finite,
  chars: Schema.Finite,
  sections: Schema.Array(Section),
  /** How many more sections there are than those listed. */
  left_out: Schema.optionalKey(Schema.Struct({ sections: Schema.Finite })),
});
export type NoteOutline = typeof NoteOutline.Type;

/** `GET /api/notes/:id/part`. Never in `body`: a part taken for the whole would be saved as it. */
export const NotePart = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  updated_at: Schema.String,
  /** The section's name, when one was asked for. */
  section: Schema.optionalKey(Schema.String),
  from_line: Schema.Finite,
  to_line: Schema.Finite,
  /** How many lines the whole note has. */
  note_lines: Schema.Finite,
  part: Schema.String,
  /** What `max_chars` left out of what was asked for, and the `from_char` that goes on from here. */
  left_out: Schema.optionalKey(Schema.Struct({ chars: Schema.Finite, from_char: Schema.Finite })),
});
export type NotePart = typeof NotePart.Type;

/** Which part: a section by its name, or lines (`12`, `12-40`, `12-`); the whole note without either. */
export type PartAsked = {
  section?: string | undefined;
  lines?: string | undefined;
  /** Where in that part to start, counted from 1. */
  from_char?: number | undefined;
  max_chars?: number | undefined;
};

// As the Read view finds a heading.
const HEADING = /^ {0,3}(#{1,6})[ \t]+(.*)$/;

type Heading = { text: string; level: number; line: number };

/** The heading's text, without the `##` that may close it. */
const headingText = (raw: string) => {
  const text = raw.trim();
  let end = text.length;
  while (text[end - 1] === "#") end--;
  return end === 0 || /\s/.test(text[end - 1]!) ? text.slice(0, end).trimEnd() : text;
};

// A character no note is written with, from the range Unicode leaves to programs.
const MARK = "\uE000";
const MARKED = new RegExp(`${MARK}(\\d+)$`);

/**
 * The headings the Read view shows, but for those inside a list or a quote. Its own parser says
 * which lines are one, since a `#` may be a comment in code or a step of a list, and it doesn't say
 * where they are: each line that could be one goes to it with its number at the end.
 */
const headingsIn = (lines: readonly string[]): Heading[] => {
  const could = new Map<number, Heading>();
  const marked = lines.map((line, i) => {
    const found = HEADING.exec(line.replace(/\r$/, ""));
    const text = found && headingText(found[2]!);
    if (!text) return line;
    could.set(i, { text, level: found[1]!.length, line: i });
    return `${found[0]} ${MARK}${i}`;
  });
  if (!could.size) return [];
  const { children } = parseMarkdown(tabsAsSpaces(marked.join("\n")), {
    headingIds: (shown) => MARKED.exec(shown)?.[1] ?? "",
  });
  return children.flatMap((node) => {
    const heading = node.type === "heading" && node.id && could.get(Number(node.id));
    return heading ? [heading] : [];
  });
};

const keyOf = (name: string) => name.trim().toLowerCase();
const cut = (name: string) =>
  name.length > MAX_NAME ? `${name.slice(0, MAX_NAME).toWellFormed()}…` : name;

/**
 * Each heading's text, then the same after the headings it is under, one more each time
 * (`Tasks`, `May > Tasks`, `Log > May > Tasks`): what may be typed for it.
 */
const pathsOf = (headings: readonly Heading[]) => {
  const above: { level: number; text: string }[] = [];
  return headings.map(({ level, text }) => {
    while (above.length && above.at(-1)!.level >= level) above.pop();
    above.push({ level, text: cut(text) });
    const paths: string[] = [];
    for (let i = above.length - 1; i >= 0; i--)
      paths.push(paths.length ? `${above[i]!.text} > ${paths.at(-1)}` : above[i]!.text);
    return paths;
  });
};

/**
 * A name for each heading that no other has: the shortest of its paths that is its alone, else that
 * numbered from the first (`Tasks (1)`), so a name that means two is never quietly one of them.
 */
const namesOf = (paths: readonly (readonly string[])[]) => {
  const counts = new Map<string, number>();
  for (const path of paths.flat()) counts.set(keyOf(path), (counts.get(keyOf(path)) ?? 0) + 1);
  const having = (path: string) => counts.get(keyOf(path))!;
  const next = new Map<string, number>();
  const taken = new Set<string>();
  return paths.map((all) => {
    const fewest = having(all.at(-1)!);
    const name = all.find((p) => p.length <= MAX_NAME && having(p) === fewest) ?? all[0]!;
    if (having(name) === 1) return name;
    let n = next.get(keyOf(name)) ?? 1;
    const numbered = () => `${name} (${n})`;
    while (counts.has(keyOf(numbered())) || taken.has(keyOf(numbered()))) n++;
    next.set(keyOf(name), n + 1);
    taken.add(keyOf(numbered()));
    return numbered();
  });
};

type Found = Section & { paths: readonly string[] };

const sectionsIn = (lines: readonly string[]): Found[] => {
  const headings = headingsIn(lines);
  const paths = pathsOf(headings);
  const names = namesOf(paths);
  // The line after each section: the next heading that isn't deeper, found from the last one back.
  const ends = Array.from<number>({ length: headings.length });
  const later: Heading[] = [];
  for (let i = headings.length - 1; i >= 0; i--) {
    while (later.length && later.at(-1)!.level > headings[i]!.level) later.pop();
    ends[i] = later.at(-1)?.line ?? lines.length;
    later.push(headings[i]!);
  }
  // Where each line starts, so that a section's size is a subtraction, however many hold it.
  const starts = [0];
  for (const line of lines) starts.push(starts.at(-1)! + line.length + 1);
  return headings.map(({ level, line }, i) => ({
    paths: paths[i]!,
    name: names[i]!,
    level,
    from_line: line + 1,
    to_line: ends[i]!,
    chars: starts[ends[i]!]! - starts[line]! - 1,
  }));
};

/** The size of a note's text and its sections, the deepest left out when there are too many. */
export function outlineOf(body: string) {
  const lines = body.split("\n");
  const all = sectionsIn(lines);
  let listed = all;
  if (all.length > MAX_OUTLINE_SECTIONS) {
    // The shallowest cover the whole note; of the level that doesn't fit, the first ones do.
    const kept = new Set(all.toSorted((a, b) => a.level - b.level).slice(0, MAX_OUTLINE_SECTIONS));
    listed = all.filter((section) => kept.has(section));
  }
  return {
    lines: lines.length,
    chars: body.length,
    sections: listed.map(({ paths: _paths, ...section }): Section => section),
    ...(listed.length < all.length && { left_out: { sections: all.length - listed.length } }),
  };
}

type Refused = { refused: Ruled; missing?: true };

const sectionNamed = (lines: readonly string[], asked: string): Found | Refused => {
  const sections = sectionsIn(lines);
  // As it was typed first: a heading's own text may start with `#`, and a long one is shown cut.
  const bare = asked.replace(/^\s*#{1,6}\s+/, "");
  for (const typed of [asked, bare, cut(asked.trim()), cut(bare.trim())]) {
    const key = keyOf(typed);
    const named = sections.find(({ name }) => keyOf(name) === key);
    if (named) return named;
    const ending = sections.filter(({ paths }) => paths.some((path) => keyOf(path) === key));
    if (ending.length === 1) return ending[0]!;
    if (ending.length)
      return { missing: true, refused: ruled("sectionRepeated", `${ending.length}`) };
  }
  return { missing: true, refused: ruled("sectionMissing") };
};

const linesNamed = (
  total: number,
  asked: string,
): Pick<Section, "from_line" | "to_line"> | Refused => {
  const [, first, dash, last] = /^(\d+)(-?)(\d*)$/.exec(asked.trim()) ?? [];
  const from = Number(first ?? 0);
  const to = last ? Number(last) : dash ? Infinity : from;
  if (from < 1 || to < from) return { refused: ruled("linesParam") };
  if (from > total) return { refused: ruled("linesPastEnd", `${total}`) };
  return { from_line: from, to_line: Math.min(to, total) };
};

/** Where to cut `text` for at most `most` characters: after a line, else inside a long one, never inside a character. */
const cutAt = (text: string, most: number) => {
  const line = text.lastIndexOf("\n", most - 1) + 1;
  if (line > 0) return line;
  const splits = /[\uD800-\uDBFF]/.test(text[most - 1]!) && /[\uDC00-\uDFFF]/.test(text[most]!);
  if (!splits) return most;
  return most > 1 ? most - 1 : most + 1;
};

const newlines = (text: string) => text.split("\n").length - 1;

/**
 * The part of `body` asked for, as it was written. Cut at `max_chars`, the parts read one after
 * the other from each `from_char` are together what was asked for.
 */
export function partOf(
  body: string,
  { section, lines: range, from_char = 1, max_chars = Infinity }: PartAsked,
): Omit<NotePart, "id" | "title" | "updated_at"> | Refused {
  if (section !== undefined && range !== undefined) return { refused: ruled("sectionOrLines") };
  const lines = body.split("\n");
  const place: (Pick<Section, "from_line" | "to_line"> & { name?: string }) | Refused =
    section !== undefined
      ? sectionNamed(lines, section)
      : range !== undefined
        ? linesNamed(lines.length, range)
        : { from_line: 1, to_line: lines.length };
  if ("refused" in place) return place;
  const whole = lines.slice(place.from_line - 1, place.to_line).join("\n");
  if (from_char > Math.max(whole.length, 1))
    return { refused: ruled("charPastEnd", `${whole.length}`) };
  const rest = whole.slice(from_char - 1);
  const end = rest.length > max_chars ? cutAt(rest, max_chars) : rest.length;
  const part = rest.slice(0, end);
  const from_line = place.from_line + newlines(whole.slice(0, from_char - 1));
  return {
    ...(place.name !== undefined && { section: place.name }),
    from_line,
    // The line break a cut part ends with is still of the line before it.
    to_line: from_line + newlines(end < rest.length ? part.replace(/\n$/, "") : part),
    note_lines: lines.length,
    part,
    ...(end < rest.length && {
      left_out: { chars: rest.length - end, from_char: from_char + end },
    }),
  };
}
