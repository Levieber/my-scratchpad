// What a visitor is given of a note's body: its component blocks (`pad-view`, `pad-stat`, …) hold
// searches and formulas written in the owner's own tags, so none reaches the response. Each is
// replaced by a placeholder naming only what the server resolved for it (`SharedNote.embeds`,
// `stats`, `totals`, `progress`), and a note an embedded view lists loses them altogether.
import type { BlockNode } from "@tanstack/markdown";
import { parseMarkdown } from "@tanstack/markdown/parser";

import { COMPONENT_NAMES, type ParsedComponent, parseComponentBlock } from "@/shared/components";
import { SHARED_FENCE } from "@/shared/shared-placeholders";

const COMPONENT_LANGS: ReadonlySet<string> = new Set(COMPONENT_NAMES);

// A fence opens after any quote marks and list markers the block is nested in.
const OPEN =
  /^((?:[ \t]*>)*[ \t]*(?:(?:[-*+]|\d{1,9}[.)])[ \t]+)*)(`{3,}|~{3,})[ \t]*([^\s`]*)(.*)$/;

type Fence = {
  /** The first and last line (inclusive) of the fence, its markers included. */
  from: number;
  to: number;
  /** What precedes the opening marker: the nesting the replacement keeps. */
  prefix: string;
  lang: string;
  meta: string;
  value: string;
};

// The marker's own width, kept for the lines inside: a list marker becomes the spaces under it.
const continued = (prefix: string) =>
  prefix.replace(/[-*+]|\d{1,9}[.)]/g, (m) => " ".repeat(m.length));

const unprefixed = (line: string, width: number) => {
  const lead = line.slice(0, width);
  return /^[ \t>]*$/.test(lead) ? line.slice(width) : line.trimStart();
};

/**
 * The fences of a body that name a component, wherever a block can nest another but not inside
 * another code block, found by lines because the parser doesn't say where a block sits. Every
 * fence is followed so a component's name inside a code block stays what it is.
 */
function componentFences(lines: readonly string[]): Fence[] {
  const found: Fence[] = [];
  for (let i = 0; i < lines.length; i++) {
    const open = OPEN.exec(lines[i]!);
    if (!open) continue;
    const [, prefix = "", marker = "", lang = "", meta = ""] = open;
    const close = new RegExp(`^(?:[ \\t]*>)*[ \\t]*\\${marker[0]}{${marker.length},}[ \\t]*$`);
    let to = i + 1;
    while (to < lines.length && !close.test(lines[to]!)) to++;
    // An unclosed fence runs to the end of the body, as it does for the parser.
    const last = Math.min(to, lines.length - 1);
    if (COMPONENT_LANGS.has(lang))
      found.push({
        from: i,
        to: last,
        prefix,
        lang,
        meta: meta.trim(),
        value: lines
          .slice(i + 1, to)
          .map((l) => unprefixed(l, prefix.length))
          .join("\n"),
      });
    i = last;
  }
  return found;
}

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
  const fences = componentFences(lines);
  const parsed = fences.map((f) => parseComponentBlock(f.lang, f.meta, f.value));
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
    next = fence.to + 1;
  });
  replaced.push(...lines.slice(next));
  const text = replaced.join("\n");
  const ok = !hasComponent(parseMarkdown(text).children);
  return {
    body: ok ? text : "",
    components: parsed.map((p) => (p.status === "ok" ? p.component : null)),
  };
}

/** A note an embedded view lists, as a visitor reads it: its component blocks left out. */
export const withoutComponents = (body: string) => withPlaceholders(body, () => null).body;
