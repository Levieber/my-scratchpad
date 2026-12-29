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

// A line that could open a component block, whatever quotes, items, boxes or footnotes it is in.
const OPENS_COMPONENT = new RegExp(
  String.raw`^(?:\s|>|[-*+]|\d+[.)]|\[[ xX]\]|\[\^[^\]]+\]:)*(?:` +
    String.raw`\`{3,}(?=[^\`]*$)|~{3,})\s*(?:${COMPONENT_NAMES.join("|")})(?![\w-])`,
);

const openersIn = (text: string) =>
  text.split(/\r\n?|\n/).filter((line) => OPENS_COMPONENT.test(line)).length;

/** How many lines that could open a component are shown as text of code, or null if one opens. */
function examplesIn(blocks: readonly BlockNode[]): number | null {
  let found = 0;
  for (const block of blocks) {
    if (block.type === "code") {
      if (COMPONENT_LANGS.has(block.lang ?? "")) return null;
      found += openersIn(block.value);
      continue;
    }
    const inside =
      block.type === "list" || block.type === "footnotes"
        ? block.items.map((item) => item.children)
        : block.type === "blockquote" || block.type === "callout" || block.type === "component"
          ? [block.children]
          : [];
    for (const children of inside) {
      const examples = examplesIn(children);
      if (examples === null) return null;
      found += examples;
    }
  }
  return found;
}

/**
 * Whether every line left that could open a component is only an example, which the page shows in
 * code. One that the page leaves out, such as in a footnote nothing refers to, isn't: the visitor
 * would still get it in the answer. The body as it is written has to agree, for whoever reads the
 * answer without the page.
 */
const onlyExamples = (body: string) => {
  const openers = openersIn(body);
  return [body, taskTextAsText(body)].every(
    (text) => examplesIn(parseMarkdown(text).children) === openers,
  );
};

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
    body: onlyExamples(text) ? text : "",
    components: parsed.map((p) => (p.status === "ok" ? p.component : null)),
  };
}

/** A note an embedded view lists, as a visitor reads it: its component blocks left out. */
export const withoutComponents = (body: string) => withPlaceholders(body, () => null).body;
