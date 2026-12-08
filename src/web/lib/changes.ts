// What a revision changed, as the note reads: its lines in runs kept, removed or added, for
// History's Changes to render each run as markdown inside its mark.
// The marks are diffLines' (shared/diff/lines.ts), the same the server's unified diff is built on,
// so Diff and Changes agree, except inside a block that only renders whole: a run is rendered on
// its own, so a code fence or a table split across two runs would render broken, and a line
// indented under an item would stand alone as code. A change anywhere in such a block marks it
// whole, the old block removed and the new one added.
import { inFences } from "@/shared/checklist";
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
  const blocks: [number, number][] = [];
  let above = -1; // the last line that wasn't blank
  text.forEach((line, i) => {
    const prose = !code[i] && above >= 0 && !code[above];
    const anchor =
      code[i] && code[i - 1]
        ? i - 1
        : prose && line.trim() && INDENTED.test(line)
          ? above
          : prose &&
              above === i - 1 &&
              (SETEXT.test(line) || (line.includes("|") && text[above]!.includes("|")))
            ? above
            : -1;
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
  // Each op's line on either side (-1 where it has none), so a block can be found among the ops.
  const sides = { a: [] as number[], b: [] as number[] };
  let ai = 0;
  let bi = 0;
  for (const op of ops) {
    sides.a.push(op.type === "insert" ? -1 : ai++);
    sides.b.push(op.type === "delete" ? -1 : bi++);
  }
  // The span of ops each block's lines take, on its own side; inserts between them are inside.
  const spans = (["a", "b"] as const).flatMap((side) => {
    const at = sides[side];
    return wholeBlocks(text[side]).map(([first, last]): [number, number] => [
      at.indexOf(first),
      at.indexOf(last),
    ]);
  });

  // An equal line inside a block that changed is changed too; that can change a block on the other
  // side, so until nothing moves.
  const changed = ops.map((op) => op.type !== "equal");
  for (let moved = true; moved;) {
    moved = false;
    for (const [from, to] of spans) {
      if (!changed.slice(from, to + 1).includes(true)) continue;
      for (let i = from; i <= to; i++)
        if (!changed[i]) {
          changed[i] = true;
          moved = true;
        }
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
