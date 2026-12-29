// What a revision changed, as the note reads: its lines in runs kept, removed or added, for
// History's Changes to render each run as markdown inside its mark.
// The marks are diffLines' (shared/diff/lines.ts), the same the server's unified diff is built on,
// so Diff and Changes agree, except inside a block that only renders whole: a run is rendered on
// its own, so a code fence or a table split across two runs would render broken, and a line
// indented under an item would stand alone as code. A change anywhere in such a block marks it
// whole, the old block removed and the new one added.
import { frontMatterLines, inFences } from "@/modules/notes/domain/checklist";
import { diffLines, lines } from "@/shared/diff/lines";

export type Mark = "kept" | "removed" | "added";

/** Consecutive lines with one mark, in the order they read. */
export type MarkedRun = { mark: Mark; lines: string[] };

// Read as code once alone: four spaces or a tab in, under an item or a paragraph.
const INDENTED = /^( {4}|\t)/;
const SETEXT = /^ {0,3}(=+|-+)\s*$/;

/**
 * Each block of `text` that renders only whole, as [first, last] line: a code fence (adjacent ones
 * as one), a run of table rows, a line with what is indented under it (blank lines between
 * included), a setext heading's text with its underline. Coarser than markdown's own blocks at
 * worst, which only marks more as changed.
 */
export function wholeBlocks(text: readonly string[]): [number, number][] {
  const code = inFences(text);
  // A run without the first rule shows front matter as text, where its fences are code.
  const front = frontMatterLines(text);
  inFences(text.slice(1, Math.max(1, front - 1))).forEach((is, i) => (code[i + 1] = is));
  const blocks: [number, number][] = [];
  let above = -1; // the last line that wasn't blank
  /** The line `i` renders only with, or -1 for none. */
  const joins = (line: string, i: number) => {
    if (code[i] && code[i - 1]) return i - 1;
    if (code[i] || above < 0 || code[above]) return -1;
    if (line.trim() && INDENTED.test(line)) return above;
    if (above !== i - 1) return -1;
    return SETEXT.test(line) || (line.includes("|") && text[above]!.includes("|")) ? above : -1;
  };
  text.forEach((line, i) => {
    const anchor = joins(line, i);
    if (line.trim()) above = i;
    if (anchor < 0) return;
    const last = blocks.at(-1);
    if (last && last[1] >= anchor) last[1] = i;
    else blocks.push([anchor, i]);
  });
  return blocks;
}

/** `previous` → `current` as runs of kept, removed and added lines. */
export function markChanges(previous: string, current: string): MarkedRun[] {
  const text = { a: lines(previous), b: lines(current) };
  const ops = diffLines(text.a, text.b);
  // The op each line of either side is, so a block can be found among the ops.
  const opOf = { a: [] as number[], b: [] as number[] };
  ops.forEach((op, i) => {
    if (op.type !== "insert") opOf.a.push(i);
    if (op.type !== "delete") opOf.b.push(i);
  });
  // The span of ops each block's lines take, on its own side; inserts between them are inside.
  const spans = (["a", "b"] as const).flatMap((side) =>
    wholeBlocks(text[side]).map(([first, last]): [number, number] => [
      opOf[side][first]!,
      opOf[side][last]!,
    ]),
  );

  // An equal line inside a block that changed is changed too; that can change a block on the other
  // side, so until nothing moves.
  const changed = ops.map((op) => op.type !== "equal");
  for (let moved = true; moved;) {
    moved = false;
    for (const [from, to] of spans) {
      // Both changed and unchanged lines in it: the block is half marked.
      if (new Set(changed.slice(from, to + 1)).size < 2) continue;
      changed.fill(true, from, to + 1);
      moved = true;
    }
  }

  // A changed stretch reads as what it was, then what it became: removed lines before added ones.
  const runs: MarkedRun[] = [];
  const push = (mark: Mark, line: string) => {
    const last = runs.at(-1);
    if (last?.mark === mark) last.lines.push(line);
    else runs.push({ mark, lines: [line] });
  };
  for (let i = 0; i < ops.length;) {
    if (!changed[i]) {
      push("kept", ops[i++]!.line);
      continue;
    }
    const added: string[] = [];
    for (; i < ops.length && changed[i]; i++) {
      const op = ops[i]!;
      if (op.type !== "insert") push("removed", op.line);
      if (op.type !== "delete") added.push(op.line);
    }
    for (const line of added) push("added", line);
  }
  return runs;
}
