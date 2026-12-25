// A note body read for the Read view: TanStack Markdown's document, with each task's checkbox
// numbered as `progress` counts tasks.
// The renderer gives no source positions, so the Nth rendered box is mapped to the Nth task line
// (notes/domain/checklist.ts); when the two readings disagree, the boxes stay read-only.
import type { BlockNode, InlineNode, MarkdownDocument } from "@tanstack/markdown";
// `<https://…>` (CommonMark's autolink) and a bare `https://…` (GFM's), which the core parser
// leaves as text. Only http(s), so nothing executable is linked.
import { autolinksExtension } from "@tanstack/markdown/extensions/autolinks";
import { parseMarkdown } from "@tanstack/markdown/parser";

import { type ComponentBlock, parseComponentBlock } from "@/modules/blocks/domain/components";
import {
  readPlaceholder,
  SHARED_FENCE,
  type SharedPlaceholder,
} from "@/modules/blocks/domain/shared-placeholders";
import { splitFiles } from "@/modules/files/ui/helpers/file-blocks";
import { inFences, tasks } from "@/modules/notes/domain/checklist";
import { noteLinks } from "@/modules/notes/ui/helpers/note-links";

/** The element the document asks for in place of a task's checkbox. */
export const TASK_TAG = "pad-task";

/** What a component element holds: a block, or on a shared page the placeholder standing for one. */
export type RenderedBlock =
  | ComponentBlock
  | { status: "placeholder"; placeholder: SharedPlaceholder };

/** The element the document asks for in place of a registered component block. */
export const COMPONENT_TAG = "pad-component";

/**
 * Each registered component block at a supported fence version, as an element in its place; its
 * source goes with it so where nothing renders components (or for non-editors on an error) it
 * still reads as the code block it was written as. Unknown components and newer versions stay code.
 */
function embedComponents(blocks: BlockNode[]) {
  blocks.forEach((block, i) => {
    if (block.type === "code") {
      const placeholder = block.lang === SHARED_FENCE ? readPlaceholder(block.value) : null;
      const parsed = placeholder
        ? ({ status: "placeholder", placeholder } as const)
        : parseComponentBlock(block.lang, block.meta, block.value);
      if (parsed.status !== "unknown")
        blocks[i] = {
          type: "component",
          name: "component",
          tagName: COMPONENT_TAG,
          attributes: {},
          properties: {
            "data-block": JSON.stringify(parsed),
            "data-source": block.value,
          },
          children: [],
        };
    } else if (block.type === "list")
      for (const item of block.items) embedComponents(item.children);
    else if (block.type === "blockquote" || block.type === "callout" || block.type === "component")
      embedComponents(block.children);
  });
}

export type ReadNote = {
  document: MarkdownDocument;
  /** Whether each rendered box is the task line it stands for, so a click may edit it. */
  editable: boolean;
};

/** What a reader sees of inline content: a task's text, to name its checkbox. */
const plain = (nodes: InlineNode[]): string =>
  nodes
    .map((n) =>
      "value" in n
        ? n.value
        : "children" in n
          ? plain(n.children)
          : n.type === "image"
            ? n.alt
            : "",
    )
    .join("");

/**
 * Numbers the task boxes in document order (an item, then what is nested in it, then the next
 * item), as the lines they come from are ordered.
 */
function numberTasks(blocks: BlockNode[], found: boolean[]) {
  for (const block of blocks) {
    if (block.type === "list")
      for (const item of block.items) {
        if (item.checked !== undefined) {
          const first = item.children[0];
          const box = {
            type: "inlineComponent" as const,
            name: "task",
            tagName: TASK_TAG,
            attributes: {},
            properties: {
              "data-index": String(found.length),
              "data-checked": String(item.checked),
              "aria-label": first?.type === "paragraph" ? plain(first.children).trim() : "",
            },
            children: [],
          };
          found.push(item.checked);
          delete item.checked;
          if (first?.type === "paragraph")
            first.children.unshift(box, { type: "text", value: " " });
          else item.children.unshift({ type: "paragraph", children: [box] });
        }
        numberTasks(item.children, found);
      }
    else if (block.type === "blockquote" || block.type === "callout" || block.type === "component")
      numberTasks(block.children, found);
  }
}

/** Gives each file on a line of its own a block of its own (files/ui/helpers/file-blocks.ts). */
const placeFiles = (blocks: BlockNode[]): BlockNode[] =>
  blocks.flatMap((block): BlockNode[] => {
    if (block.type === "paragraph") return splitFiles(block, plain) ?? [block];
    if (block.type === "list")
      for (const item of block.items) item.children = placeFiles(item.children);
    else if (block.type === "blockquote" || block.type === "callout" || block.type === "component")
      block.children = placeFiles(block.children);
    return [block];
  });

const autolinks = autolinksExtension();

const TASK_LINE = /^(\s*(?:[-*+]|\d{1,9}[.)])[ \t]+\[[ xX]\][ \t]+)(.*)$/;
const ORDERED_START = /^(\d{1,9})([.)])(?=\s|$)/;
const BLOCK_START = /^(?:#{1,6}(?=\s|$)|[-*+](?=\s|$)|([-*_])(?:\s*\1){2,}\s*$|>|`{3,}|~{3,})/;

/**
 * The renderer parses what follows a task's box as blocks, so `- [ ] 1. Title` became a box
 * holding a numbered list. In GFM that text is the item's paragraph: escaping where it would open
 * a block keeps it the text it reads as, beside its box. Lines stay where they were, so the boxes
 * still map to `tasks`; the stored body is never touched.
 */
function taskTextAsText(body: string) {
  const lines = body.split("\n");
  const code = inFences(lines);
  return lines
    .map((line, i) => {
      const m = code[i] ? null : TASK_LINE.exec(line);
      if (!m) return line;
      const [, box, text] = m as unknown as [string, string, string];
      if (ORDERED_START.test(text)) return box + text.replace(ORDERED_START, "$1\\$2");
      return BLOCK_START.test(text) ? `${box}\\${text}` : line;
    })
    .join("\n");
}

export function readNote(body: string): ReadNote {
  const document = parseMarkdown(taskTextAsText(body), { extensions: [autolinks, noteLinks] });
  const rendered: boolean[] = [];
  numberTasks(document.children, rendered);
  embedComponents(document.children);
  document.children = placeFiles(document.children);
  const source = tasks(body);
  const editable =
    rendered.length === source.length && rendered.every((done, i) => done === source[i]!.done);
  return { document, editable };
}
