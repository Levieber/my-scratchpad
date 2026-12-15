// Changing a value typed into a note's `pad-input` (a block of its own, or an item of a
// `pad-row`) by rewriting the note's body. Only the value's text changes, so the
// rest of the note stays byte for byte, and the edit is an ordinary save of the note (its history,
// its agents). Pure: the web app calls it on the body it holds.

const FENCE = /^(\s*)(`{3,}|~{3,})\s*([^\s`]*)/;

/** A fenced block's place in a body: the lines of its code, and its language. */
type Fence = { lang: string; from: number; to: number };

function fences(lines: readonly string[]): Fence[] {
  const found: Fence[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    const open = FENCE.exec(lines[i]!);
    if (!open) continue;
    const mark = open[2]!;
    let end = i + 1;
    while (end < lines.length) {
      const close = /^\s*(`{3,}|~{3,})\s*$/.exec(lines[end]!);
      if (close && close[1]![0] === mark[0] && close[1]!.length >= mark.length) break;
      end += 1;
    }
    found.push({ lang: open[3] ?? "", from: i + 1, to: end });
    i = end;
  }
  return found;
}

/** `value` as a TOML basic string, or null when no quoting of it would read back the same. */
const basic = (value: string) =>
  /[\n\r]/.test(value) ? null : `"${value.replace(/[\\"]/g, "\\$&")}"`;

/** The line ranges of the tables of a block that could be a `pad-input`: the block, or each `[[items]]` of a row. */
function tables(lines: readonly string[], { lang, from, to }: Fence): [number, number][] {
  if (lang === "pad-input") return [[from, to]];
  if (lang !== "pad-row") return [];
  const starts: number[] = [];
  for (let i = from; i < to; i += 1)
    if (/^\s*\[\[items\]\]\s*$/.test(lines[i]!)) starts.push(i + 1);
  return starts.map((start, n) => [start, starts[n + 1] ? starts[n + 1]! - 1 : to]);
}

/**
 * `body` with the input `name` set to `value`, or null when no `pad-input` of the body declares
 * it: a block of its own, or an item of a `pad-row`.
 */
export function setInputValue(body: string, name: string, value: string): string | null {
  const lines = body.split("\n");
  const wanted = name.trim().toLowerCase();
  const quoted = basic(value);
  if (quoted === null) return null;
  for (const fence of fences(lines))
    for (const [from, to] of tables(lines, fence)) {
      const table = lines.slice(from, to);
      const isInput =
        fence.lang === "pad-input" || table.some((l) => /^\s*type\s*=\s*(["'])pad-input\1/.test(l));
      const named = table.some((l) => {
        const m = /^\s*name\s*=\s*(["'])(.*)\1\s*$/.exec(l);
        return m?.[2]?.trim().toLowerCase() === wanted;
      });
      if (!isInput || !named) continue;
      const at = table.findIndex((l) => /^\s*value\s*=/.test(l));
      if (at >= 0) lines[from + at] = lines[from + at]!.replace(/=.*$/, `= ${quoted}`);
      else {
        // After the last line of the table that says something, not into the blank lines between.
        let end = to;
        while (end > from && !lines[end - 1]!.trim()) end -= 1;
        lines.splice(end, 0, `value = ${quoted}`);
      }
      return lines.join("\n");
    }
  return null;
}
