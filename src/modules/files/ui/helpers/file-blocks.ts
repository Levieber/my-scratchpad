// The files of a note where they stand on a line of their own: shown as an image or a card, which
// a paragraph can't hold. Within a sentence, one stays part of it.
import type { BlockNode, InlineNode } from "@tanstack/markdown";

import { fileIdIn } from "@/modules/files/domain/files";

/** The element the document asks for in place of a file's line. */
export const FILE_TAG = "pad-file";

export type FileProps = { "data-id": string; "data-label": string; "data-kind": "image" | "link" };

const isBlank = (node: InlineNode) => node.type === "text" && node.value.trim() === "";

/** A paragraph's lines; a text runs over several. */
function linesOf(nodes: readonly InlineNode[]) {
  const lines: InlineNode[][] = [[]];
  for (const node of nodes) {
    if (node.type !== "text") lines.at(-1)!.push(node);
    else
      node.value.split("\n").forEach((value, i) => {
        if (i) lines.push([]);
        if (value) lines.at(-1)!.push({ type: "text", value });
      });
  }
  return lines;
}

/** The file a line is, when it holds nothing else. */
function fileOf(line: readonly InlineNode[], plain: (nodes: InlineNode[]) => string) {
  const [node, more] = line.filter((n) => !isBlank(n) && n.type !== "break");
  if (more || (node?.type !== "image" && node?.type !== "link")) return undefined;
  const id = fileIdIn(node.type === "image" ? node.src : node.href);
  if (!id) return undefined;
  const kind = node.type;
  return { id, kind, label: kind === "image" ? node.alt : plain(node.children) };
}

/** `paragraph` with each file on a line of its own as a block; null when it has none. */
export function splitFiles(
  paragraph: Extract<BlockNode, { type: "paragraph" }>,
  plain: (nodes: InlineNode[]) => string,
): BlockNode[] | null {
  const blocks: BlockNode[] = [];
  let text: InlineNode[] = [];
  let found = false;
  const endText = () => {
    if (!text.every(isBlank)) blocks.push({ ...paragraph, children: text });
    text = [];
  };
  for (const line of linesOf(paragraph.children)) {
    const file = fileOf(line, plain);
    if (file) {
      found = true;
      endText();
      blocks.push({
        type: "component",
        name: "file",
        tagName: FILE_TAG,
        attributes: {},
        properties: {
          "data-id": file.id,
          "data-label": file.label,
          "data-kind": file.kind,
        } satisfies FileProps,
        children: [],
      });
    } else {
      if (text.length) text.push({ type: "text", value: "\n" });
      text.push(...line);
    }
  }
  endText();
  return found ? blocks : null;
}
