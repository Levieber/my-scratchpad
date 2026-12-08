// What a revision changed, as the note reads: its lines in runs kept, removed or added, for
// History's Changes to render each run as markdown inside its mark.
// The marks are diffLines' (shared/diff/lines.ts), the same the server's unified diff is built on,
// so Diff and Changes agree, except inside code fences: a run is rendered on its own, so a fence
// split across two runs would render as two broken blocks. A change anywhere in a fenced block
// marks it whole, the old block removed and the new one added.
import { inFences } from "@/shared/checklist";
import { diffLines, lines } from "@/shared/diff/lines";

export type Mark = "kept" | "removed" | "added";

/** Consecutive lines with one mark, in the order they read. */
export type MarkedRun = { mark: Mark; lines: string[] };

/** Each fenced block of `text` as [first, last] line, adjacent ones as one. */
function fencedBlocks(text: string[]): [number, number][] {
  const blocks: [number, number][] = [];
  inFences(text).forEach((code, i) => {
    if (!code) return;
    const last = blocks.at(-1);
    if (last && last[1] === i - 1) last[1] = i;
    else blocks.push([i, i]);
  });
  return blocks;
}

/** `previous` → `current` as runs of kept, removed and added lines. */
export function markChanges(previous: string, current: string): MarkedRun[] {
  const ops = diffLines(lines(previous), lines(current));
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
    const text = side === "a" ? lines(previous) : lines(current);
    const at = sides[side];
    return fencedBlocks(text).map(([first, last]): [number, number] => [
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
