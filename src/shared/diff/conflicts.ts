// Structured parsing and one-click resolution of `<<<<<<<` / `=======` / `>>>>>>>` conflict blocks
// in a note body. Pure and line-exact so resolving one hunk leaves every other byte untouched.

export type ConflictChoice = "mine" | "theirs" | "both";

export type ConflictBlock = {
  /** 0-based index among conflicts in the body. */
  index: number;
  /** 0-based start line (inclusive, the `<<<<<<<` line). */
  startLine: number;
  /** 0-based end line (exclusive, one past the `>>>>>>>` line). */
  endLine: number;
  mineLabel: string;
  theirsLabel: string;
  /** Author extracted from `>>>>>>> saved elsewhere (<author>)`, or null. */
  author: string | null;
  mineLines: string[];
  theirsLines: string[];
  /** Raw markdown of this conflict block verbatim, without a trailing newline. */
  raw: string;
};

export type BodySegment =
  | { type: "text"; startLine: number; endLine: number; text: string }
  | { type: "conflict"; conflict: ConflictBlock };

const OPEN = /^<{7}(?: (.*))?$/;
const SPLIT = /^={7}$/;
const CLOSE = /^>{7}(?: (.*))?$/;
const AUTHOR_TAG = /^saved elsewhere \((.+)\)$/;

const extractAuthor = (label: string): string | null => {
  const m = AUTHOR_TAG.exec(label.trim());
  const author = m?.[1]?.trim();
  return author ? author : null;
};

/** Finds every complete `<<<<<<<` / `=======` / `>>>>>>>` conflict block in `body`. */
export function parseConflicts(body: string): ConflictBlock[] {
  if (!body.includes("<<<<<<<")) return [];
  const all = body.split("\n");
  const blocks: ConflictBlock[] = [];
  let i = 0;

  while (i < all.length) {
    const open = OPEN.exec(all[i]!);
    if (!open) {
      i++;
      continue;
    }

    const startLine = i;
    const mineLabel = (open[1] ?? "").trim();
    let splitLine = -1;
    let closeLine = -1;
    let theirsLabel = "";
    let nestedOpen = -1;

    for (let j = i + 1; j < all.length; j++) {
      const line = all[j]!;
      if (OPEN.test(line)) {
        nestedOpen = j;
        break;
      }
      if (splitLine === -1) {
        if (SPLIT.test(line)) splitLine = j;
        else if (CLOSE.test(line)) break;
      } else {
        const close = CLOSE.exec(line);
        if (close) {
          closeLine = j;
          theirsLabel = (close[1] ?? "").trim();
          break;
        }
        if (SPLIT.test(line)) break;
      }
    }

    if (splitLine !== -1 && closeLine !== -1) {
      const endLine = closeLine + 1;
      blocks.push({
        index: blocks.length,
        startLine,
        endLine,
        mineLabel,
        theirsLabel,
        author: extractAuthor(theirsLabel),
        mineLines: all.slice(startLine + 1, splitLine),
        theirsLines: all.slice(splitLine + 1, closeLine),
        raw: all.slice(startLine, endLine).join("\n"),
      });
      i = endLine;
    } else if (nestedOpen !== -1) {
      i = nestedOpen;
    } else {
      i++;
    }
  }

  return blocks;
}

/** Fast check for whether `body` contains at least one complete conflict block. */
export const hasConflicts = (body: string): boolean => parseConflicts(body).length > 0;

/**
 * Partitions `body` into alternating plain-text and conflict segments covering every line exactly
 * once. Rejoining each segment's lines with `\n` reproduces `body` byte-for-byte.
 */
export function splitConflicts(body: string): BodySegment[] {
  const conflicts = parseConflicts(body);
  if (conflicts.length === 0) {
    return [{ type: "text", startLine: 0, endLine: body.split("\n").length, text: body }];
  }
  const all = body.split("\n");
  const segments: BodySegment[] = [];
  let pos = 0;

  for (const conflict of conflicts) {
    if (conflict.startLine > pos) {
      segments.push({
        type: "text",
        startLine: pos,
        endLine: conflict.startLine,
        text: all.slice(pos, conflict.startLine).join("\n"),
      });
    }
    segments.push({ type: "conflict", conflict });
    pos = conflict.endLine;
  }

  if (pos < all.length) {
    segments.push({
      type: "text",
      startLine: pos,
      endLine: all.length,
      text: all.slice(pos).join("\n"),
    });
  }

  return segments;
}

/** Replaces only conflict `index` with the chosen side(s), returning null if out of range. */
export function resolveConflict(
  body: string,
  index: number,
  choice: ConflictChoice,
): string | null {
  const conflict = parseConflicts(body)[index];
  if (!conflict) return null;
  const all = body.split("\n");
  const replacement =
    choice === "mine"
      ? conflict.mineLines
      : choice === "theirs"
        ? conflict.theirsLines
        : [...conflict.mineLines, ...conflict.theirsLines];
  return [...all.slice(0, conflict.startLine), ...replacement, ...all.slice(conflict.endLine)].join(
    "\n",
  );
}

/** Replaces conflict `index`'s raw lines with `nextRaw` (used by inline Raw editing in Write view). */
export function replaceConflictRaw(body: string, index: number, nextRaw: string): string | null {
  const conflict = parseConflicts(body)[index];
  if (!conflict) return null;
  const all = body.split("\n");
  const replacement = nextRaw === "" ? [] : nextRaw.split("\n");
  return [...all.slice(0, conflict.startLine), ...replacement, ...all.slice(conflict.endLine)].join(
    "\n",
  );
}

/** Replaces a plain-text segment's line range `[startLine, endLine)` with `nextText`. */
export function replaceTextSegment(
  body: string,
  startLine: number,
  endLine: number,
  nextText: string,
): string {
  const all = body.split("\n");
  const replacement = nextText === "" ? [] : nextText.split("\n");
  return [...all.slice(0, startLine), ...replacement, ...all.slice(endLine)].join("\n");
}
