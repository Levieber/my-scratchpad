// Where a text's fenced code blocks are, found by lines because the Markdown parser doesn't say
// where a block sits. One reading for all that looks for component blocks: what is told wrong when
// a note is saved, and what is kept from a visitor, are the blocks the app shows.

// A fence opens after any quote marks and list markers the block is nested in.
const OPEN = /^((?:[ \t]*>)*[ \t]*(?:(?:[-*+]|\d{1,9}[.)])[ \t]+)*)(`{3,}|~{3,})([^\n]*)$/;

export type Fence = {
  /** The lines the fence takes, its markers included: from the first to before `end`. */
  from: number;
  end: number;
  /** Where its code ends: `end`, or its closing marker. */
  to: number;
  /** What precedes the opening marker: the nesting it is in. */
  prefix: string;
  lang: string;
  meta: string | undefined;
  code: string;
};

/** What the lines under a prefix start with: a list marker becomes the spaces under it. */
export const continued = (prefix: string) =>
  prefix.replace(/[-*+]|\d{1,9}[.)]/g, (m) => " ".repeat(m.length));

/** Reads a line as one inside `prefix`; null when it is out of the quote, which ends the block. */
function inside(prefix: string) {
  const depth = prefix.split(">").length - 1;
  const width = prefix.length - (prefix.lastIndexOf(">") + 1);
  const quote = new RegExp(`^(?:[ \\t]*>){${depth}}`);
  const indent = new RegExp(`^[ \\t]{0,${width}}`);
  return (line: string) => (quote.test(line) ? line.replace(quote, "").replace(indent, "") : null);
}

/** Every fenced block of a text; one left open runs to the end of the text, or of its quote. */
export function fencesIn(lines: readonly string[]): Fence[] {
  const found: Fence[] = [];
  let from = 0;
  while (from < lines.length) {
    const open = OPEN.exec(lines[from]!);
    const [, prefix = "", marker = "", info = ""] = open ?? [];
    // CommonMark: what follows backticks can't have any, or it is code in a line.
    if (!open || (marker[0] === "`" && info.includes("`"))) {
      from++;
      continue;
    }
    const read = inside(prefix);
    const close = new RegExp(`^[ \\t]*${marker[0]}{${marker.length},}\\s*$`);
    const code: string[] = [];
    let end = from + 1;
    for (; end < lines.length; end++) {
      const line = read(lines[end]!);
      if (line === null) break;
      if (close.test(line)) {
        end++;
        break;
      }
      code.push(line);
    }
    const [, lang = "", meta = ""] = /^(\S*)(.*)$/s.exec(info.trim())!;
    const said = meta.trim() || undefined;
    found.push({
      from,
      end,
      to: from + 1 + code.length,
      prefix,
      lang,
      meta: said,
      code: code.join("\n"),
    });
    from = end;
  }
  return found;
}
