// Changing a value typed into a note's component blocks by rewriting the note's body: a field
// above a `pad-view` block, or a `pad-input` block's own. Only the value's text changes, so the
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

/**
 * `body` with the input `name` set to `value`, or null when no block of the body declares it. A
 * `pad-input` block's `value`, or the value in the `name | label | type | value` line of a
 * `pad-view` or `pad-row` block's `inputs`.
 */
export function setInputValue(body: string, name: string, value: string): string | null {
  const lines = body.split("\n");
  const wanted = name.trim().toLowerCase();
  for (const { lang, from, to } of fences(lines)) {
    if (lang === "pad-input") {
      const block = lines.slice(from, to);
      const named = block.some((l) => {
        const m = /^\s*name\s*=\s*(["'])(.*)\1\s*$/.exec(l);
        return m?.[2]?.trim().toLowerCase() === wanted;
      });
      const quoted = basic(value);
      if (!named || quoted === null) continue;
      const at = block.findIndex((l) => /^\s*value\s*=/.test(l));
      if (at >= 0) lines[from + at] = lines[from + at]!.replace(/=.*$/, `= ${quoted}`);
      else lines.splice(to, 0, `value = ${quoted}`);
      return lines.join("\n");
    }
    if (lang !== "pad-view" && lang !== "pad-row") continue;
    for (let i = from; i < to; i += 1) {
      const line = lines[i]!;
      // Each string of the line that is an input line of this name: `"usd | USD | number | 5"`.
      const replaced = line.replace(
        /(["'])((?:(?!\1).)*)\1/g,
        (all, quote: string, text: string) => {
          const parts = text.split("|");
          if (parts.length < 4 || parts[0]!.trim().toLowerCase() !== wanted) return all;
          const typed = [...parts.slice(0, 3), ` ${value}`].join("|");
          if (quote === "'")
            return value.includes("'") || /[\n\r]/.test(value) ? all : `'${typed}'`;
          return basic(typed) ?? all;
        },
      );
      if (replaced !== line) {
        lines[i] = replaced;
        return lines.join("\n");
      }
    }
  }
  return null;
}
