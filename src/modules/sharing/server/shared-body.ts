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
import { taskTextAsText } from "@/modules/notes/domain/task-text";

const COMPONENT_LANGS: ReadonlySet<string> = new Set(COMPONENT_NAMES);

const OPENER = new RegExp(
  String.raw`(?:(?<!\`)\`{3,}|(?<!~)~{3,})[^\S\r\n]*(?:${COMPONENT_NAMES.join("|")})`,
  "g",
);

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

/**
 * The code of each component block that a reader finds in a body, or null when what could open one
 * isn't shown at all, such as in a footnote nothing refers to: the visitor would still get it in
 * the answer. The body is read as the page reads it, and as it is written, for whoever reads the
 * answer without the page.
 */
function componentCode(body: string): string[] | null {
  const found: string[] = [];
  // Each opener gets a name of its own, to find it again in what is shown. It is random, so that no
  // note can hold it already.
  const mark = `x${crypto.randomUUID().replaceAll("-", "")}y`;
  let openers = 0;
  const marked = body.replace(OPENER, (opener) => `${opener}${mark}${openers++}z`);
  for (const read of [(text: string) => text, taskTextAsText]) {
    const { children } = parseMarkdown(read(body));
    for (const { lang, value } of codeIn(children))
      if (COMPONENT_LANGS.has(lang ?? "")) found.push(value);
    if (!openers) continue;
    const shown = JSON.stringify(parseMarkdown(read(marked)).children);
    const seen = new Set(shown.match(new RegExp(`${mark}\\d+z`, "g")));
    if (seen.size < openers) return null;
  }
  return found;
}

/** The text of some code, without what a quote or an item adds to its lines. */
const bare = (code: string) =>
  code
    .split(/\r\n?|\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .join("\n");

/** More blocks than this that weren't removed as they are read, and the body is given up. */
const MAX_UNLIKE = 50;

/** Whether `text` has nothing left of the components of `body`, whose code in `removed` is gone. */
function nothingLeft(body: string, removed: readonly string[], text: string): boolean {
  const gone = removed.map(bare);
  const same = new Set(gone);
  const unlike = componentCode(body)
    ?.map(bare)
    .filter((code) => code && !same.has(code));
  if (!unlike || unlike.length > MAX_UNLIKE) return false;
  // A fence left open in an item ends with it for a reader, and more than that was removed.
  const all = `\n${gone.join("\n")}\n`;
  return unlike.every((code) => all.includes(`\n${code}\n`)) && componentCode(text)?.length === 0;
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
    body: nothingLeft(
      body,
      fences.map(({ code }) => code),
      text,
    )
      ? text
      : "",
    components: parsed.map((p) => (p.status === "ok" ? p.component : null)),
  };
}

/** A note an embedded view lists, as a visitor reads it: its component blocks left out. */
export const withoutComponents = (body: string) => withPlaceholders(body, () => null).body;
