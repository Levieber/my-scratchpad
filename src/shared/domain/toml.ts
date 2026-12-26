// The single module allowed to import the TOML parser (`test/architecture.test.ts`), so swapping
// the parser library changes this file only. Runs identically in Bun and the browser.
import { parse, TomlError } from "smol-toml";

export type TomlParseError = {
  /** Single-line reason from the parser. */
  message: string;
  /** 1-based line number where parsing failed, when known. */
  line?: number | undefined;
  /** 1-based column number where parsing failed, when known. */
  column?: number | undefined;
  /** True when the failing line appears to contain an unquoted `#` turned into a TOML comment. */
  unquotedHash?: boolean | undefined;
};

export type TomlResult =
  | { ok: true; value: Record<string, unknown> }
  | { ok: false; error: TomlParseError };

/** Whether a failing line contains a `#` outside quotes after a key/value separator (`=` or `:`). */
function hasUnquotedHash(line: string): boolean {
  let quote: '"' | "'" | null = null;
  let seenSeparator = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (quote === '"') {
      if (ch === "\\") i++;
      else if (ch === '"') quote = null;
      continue;
    }
    if (quote === "'") {
      if (ch === "'") quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === "=" || ch === ":") {
      seenSeparator = true;
    } else if (ch === "#") {
      return seenSeparator;
    }
  }
  return false;
}

/** First line of a parser message (smol-toml appends a multi-line code snippet after it). */
const firstLine = (text: string) => text.split("\n")[0]?.trim() || "Invalid TOML";

/** Parses a TOML document without throwing; rejects unsafe prototype keys and excessive depth. */
export function parseToml(input: string): TomlResult {
  try {
    const value = parse(input, { unsafeKeyBehaviour: "throw", maxDepth: 16 });
    return { ok: true, value };
  } catch (err) {
    if (err instanceof TomlError) {
      const lineText = err.line > 0 ? (input.split("\n")[err.line - 1] ?? "") : "";
      const unquotedHash = hasUnquotedHash(lineText);
      return {
        ok: false,
        error: {
          message: firstLine(err.message),
          ...(err.line > 0 && { line: err.line }),
          ...(err.column > 0 && { column: err.column }),
          ...(unquotedHash && { unquotedHash: true }),
        },
      };
    }
    return {
      ok: false,
      error: { message: err instanceof Error ? firstLine(err.message) : "Invalid TOML" },
    };
  }
}

/** A TOML file that has to be right: throws, naming the line, when it can't be read. */
export function readToml(input: string): Record<string, unknown> {
  const parsed = parseToml(input);
  if (parsed.ok) return parsed.value;
  const { message, line } = parsed.error;
  throw new Error(line === undefined ? message : `${message} (line ${line})`);
}
