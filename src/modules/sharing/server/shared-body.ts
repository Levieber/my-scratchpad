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

const COMPONENT_LANGS: ReadonlySet<string> = new Set(COMPONENT_NAMES);

/** Whether the parser still reads a component block anywhere in the body. */
function hasComponent(blocks: readonly BlockNode[]): boolean {
  return blocks.some((block) => {
    if (block.type === "code") return COMPONENT_LANGS.has(block.lang ?? "");
    if (block.type === "list") return block.items.some((item) => hasComponent(item.children));
    return (
      (block.type === "blockquote" || block.type === "callout" || block.type === "component") &&
      hasComponent(block.children)
    );
  });
}

const FOOTNOTE = /^ {0,3}\[\^[^\]]+\]:[ \t]*(.*)$/;
const FOOTNOTE_LINE = /^(?: {4}|\t)/;

/**
 * What each footnote of a body holds, as the parser reads it. The document has only those the text
 * refers to, and the first of two with one name, but the body that goes out has them all.
 */
function footnotesIn(body: string): string[] {
  const found: string[][] = [];
  let open: string[] | null = null;
  for (const line of body.split(/\r\n?|\n/)) {
    const [, first] = FOOTNOTE.exec(line) ?? [];
    if (first !== undefined) found.push((open = [first]));
    else if (open && FOOTNOTE_LINE.test(line)) open.push(line.replace(FOOTNOTE_LINE, ""));
    else open = null;
  }
  return found.map((lines) => lines.join("\n"));
}

/**
 * The body with each component fence replaced by `placeholder`'s lines (none: removed), and the
 * components each held. A body the parser still finds a component in, which the line scan
 * missed, is given up whole: nothing of the owner's searches goes out on a guess.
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
  const ok = ![text, ...footnotesIn(text)].some((part) =>
    hasComponent(parseMarkdown(part).children),
  );
  return {
    body: ok ? text : "",
    components: parsed.map((p) => (p.status === "ok" ? p.component : null)),
  };
}

/** A note an embedded view lists, as a visitor reads it: its component blocks left out. */
export const withoutComponents = (body: string) => withPlaceholders(body, () => null).body;
