// What a visitor is given of a note's body: its component blocks (`pad-view`, `pad-stat`, …) hold
// searches and formulas written in the owner's own tags, so none reaches the response. Each is
// replaced by a placeholder naming only what the server resolved for it (`SharedNote.embeds`,
// `stats`, `totals`, `progress`), and a note an embedded view lists loses them altogether.
import type { BlockNode } from "@tanstack/markdown";
import { parseMarkdown } from "@tanstack/markdown/parser";

import {
  COMPONENT_NAMES,
  type ParsedComponent,
  parseComponentBlock,
} from "@/modules/blocks/domain/components";
import { continued, fencesIn } from "@/modules/blocks/domain/fences";
import { SHARED_FENCE } from "@/modules/blocks/domain/shared-placeholders";
import { asPageReads, taskTextAsText } from "@/modules/notes/domain/task-text";

const COMPONENT_LANGS: ReadonlySet<string> = new Set(COMPONENT_NAMES);

const FENCED = String.raw`(?:\`{3,}|~{3,})[^\S\r\n]*(?:${COMPONENT_NAMES.join("|")})`;
/** How a line starts that could open a component, whatever it is in: quotes, items, footnotes. */
const OPENER = new RegExp(String.raw`^(?:\s|>|[-*+]|\d+[.)]|\[[ xX]\]|\[\^[^\]]+\]:)*${FENCED}`);
const MENTIONS = new RegExp(String.raw`(?<![\`~])${FENCED}`);
const FOOTNOTE = /^( {0,3}\[\^[^\]]+)(?=\]:)/;
/** With more than this and a component, a body is given up: each visit would read them all. */
const MAX_FOOTNOTES = 5000;

/** Where the parser ends a line. */
const BREAK = /\r\n?|\n/;

/** A body with each of its lines changed, and what ends them left as it was. */
const eachLine = (body: string, change: (text: string, line: number) => string) =>
  body
    .split(/(\r\n?|\n)/)
    .map((text, i) => (i % 2 ? text : change(text, i / 2)))
    .join("");

/** Every code block of a document, wherever it is. */
function codeIn(blocks: readonly BlockNode[]): Extract<BlockNode, { type: "code" }>[] {
  return blocks.flatMap((block) => {
    if (block.type === "code") return [block];
    if (block.type === "list" || block.type === "footnotes")
      return block.items.flatMap((item) => codeIn(item.children));
    if (block.type === "blockquote" || block.type === "callout" || block.type === "component")
      return codeIn(block.children);
    return [];
  });
}

/** A component block as a reader finds it: the line that opens it, from 0, and its code. */
type Found = { line: number; code: string };

/**
 * The component blocks that a reader finds in a body, or null when what could open one isn't shown
 * at all, such as in a footnote nothing refers to: the visitor would still get it in the answer.
 * The body is read as the page reads it, and as it is written, for whoever reads the answer without
 * the page. With `hidden`, what the page leaves out is read too.
 */
function componentsRead(body: string, hidden: boolean): Found[] | null {
  if (!MENTIONS.test(body)) return [];
  // Each opener gets a name of its own, to find it again in what is shown. It is random, so that no
  // note can hold it already.
  const mark = `x${crypto.randomUUID().replaceAll("-", "")}y`;
  const lineOf: number[] = [];
  const marked = eachLine(body, (text, line) =>
    text.replace(OPENER, (opener) => `${opener}${mark}${lineOf.push(line) - 1}z`),
  );
  const written = Array.from(new Set([marked, taskTextAsText(marked), asPageReads(marked)]));
  const texts = [...written];
  if (hidden) {
    // Referred to from the top, a footnote is shown, and front matter is no longer that. Each gets a
    // label of its own, since only the first of two with one label can be.
    for (const text of written) {
      const refs: string[] = [];
      const labelled = eachLine(text.replace(/^\uFEFF/, ""), (line) =>
        line.replace(FOOTNOTE, (start) => {
          const label = `${start}${mark}n${refs.length}z`;
          refs.push(`${label.trimStart()}]`);
          return label;
        }),
      );
      if (refs.length > MAX_FOOTNOTES) return null;
      texts.push(`.${refs.join(" ")}\n\n${labelled}`);
    }
  }
  const marks = new RegExp(`${mark}(\\d+)z`, "g");
  const added = new RegExp(`${mark}n?\\d+z`, "g");
  const found: Found[] = [];
  const seen = new Set<string>();
  for (const text of texts) {
    const { children } = parseMarkdown(text);
    for (const { lang = "", value } of codeIn(children)) {
      if (!COMPONENT_LANGS.has(lang.replace(marks, ""))) continue;
      const line = lineOf[Number([...lang.matchAll(marks)][0]?.[1])];
      if (line === undefined) return null;
      found.push({ line, code: value.replace(added, "") });
    }
    for (const [, opener] of JSON.stringify(children).matchAll(marks)) seen.add(opener!);
  }
  return seen.size === lineOf.length ? found : null;
}

/** Whether `text`, which is `body` without the lines of `fences`, has nothing left of a component. */
function nothingLeft(
  body: string,
  fences: readonly { from: number; end: number }[],
  text: string,
): boolean {
  // `fences` counts the lines that end in \n, and the parser ends one at \r alone too.
  const lines = body.split(BREAK);
  const starts = [0];
  for (const line of body.split("\n"))
    starts.push(starts.at(-1)! + `${line}\n`.split(BREAK).length - 1);
  const removedTo: number[] = [];
  for (const { from, end } of fences)
    for (let i = starts[from]!; i < starts[end]!; i++) removedTo[i] = starts[end]!;
  // Each line of a block's code is looked for below the line that opens it, up to where it was
  // removed. A fence left open in an item ends with it for a reader, so more may be gone than that.
  const isGone = ({ line, code }: Found) => {
    const end = removedTo[line] ?? 0;
    let at = line;
    for (const part of code.split("\n")) {
      const wanted = part.trim();
      if (!wanted) continue;
      do at++;
      while (at < end && !lines[at]!.trimEnd().endsWith(wanted));
      if (at >= end) return false;
    }
    return end > 0;
  };
  return (
    (componentsRead(body, true)?.every(isGone) ?? false) &&
    componentsRead(text, false)?.length === 0
  );
}

/**
 * The body with each component fence replaced by `placeholder`'s lines (none: removed), and the
 * components each held. A body that may still hold one, which the line scan missed, is
 * given up whole: nothing of the owner's searches goes out on a guess.
 */
export function withPlaceholders(
  body: string,
  /** `line` is where the fence opens, from 1. */
  placeholder: (component: ParsedComponent | null, line: number) => string | null,
) {
  const lines = body.split("\n");
  const fences = fencesIn(lines).filter(({ lang }) => COMPONENT_LANGS.has(lang));
  const parsed = fences.map((f) => parseComponentBlock(f.lang, f.meta, f.code));
  const replaced: string[] = [];
  let next = 0;
  fences.forEach((fence, i) => {
    replaced.push(...lines.slice(next, fence.from));
    const result = parsed[i]!;
    const text = placeholder(result.status === "ok" ? result.component : null, fence.from + 1);
    if (text !== null) {
      const inner = continued(fence.prefix);
      replaced.push(`${fence.prefix}\`\`\`${SHARED_FENCE}`, `${inner}${text}`, `${inner}\`\`\``);
    }
    next = fence.end;
  });
  replaced.push(...lines.slice(next));
  const text = replaced.join("\n");
  return {
    body: nothingLeft(body, fences, text) ? text : "",
    components: parsed.map((p) => (p.status === "ok" ? p.component : null)),
  };
}

/** A note an embedded view lists, as a visitor reads it: its component blocks left out. */
export const withoutComponents = (body: string) => withPlaceholders(body, () => null).body;

/** The notes, one each, that have a text and of which a visitor is given none of it. */
export const withTextHidden = (notes: readonly { id: string; title: string; body: string }[]) =>
  [...new Map(notes.map((note) => [note.id, note])).values()]
    .filter(({ body }) => body !== "" && withPlaceholders(body, () => "").body === "")
    .map(({ id, title }) => ({ id, title }));
