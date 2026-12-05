/**
 * The search box's small language, shared by the server (which runs it) and the PWA (which edits
 * it when a chip is clicked or a suggestion picked). Every word that isn't an operator is
 * full-text search. The operators:
 *
 * - `kind:<kind>`, `author:<who>`: one kind, one author. `author:` takes `human`, `agent` (anyone
 *   who isn't the human) or an author's name, e.g. `author:claude-code`. A kind for a use case
 *   isn't needed: `kind:reference #launch` finds launch checklists.
 * - `#tag`: every one must be on the note. `#status:*` matches any value of the prefix `status:`,
 *   and `#a|#b` either tag (a group may mix in a prefix: `#status:*|#urgent`).
 * - `in:<page>`: the notes under a page, at any depth; a page id, or a title (`in:"Two words"`),
 *   which names the page a link with that title opens.
 * - A leading `-` excludes: `-#tag`, `-#status:*`, `-kind:reference`, `-author:human`.
 */
export type ParsedQuery = {
  text: string;
  kind?: string;
  author?: string;
  /** Plain `#tag`s, the ones a tag chip shows pressed. */
  tags: string[];
  in?: string;
  /** Every other tag condition: one of each group; a pattern ending in `*` is a prefix. */
  anyTags?: string[][];
  notTags?: string[];
  notKinds?: string[];
  notAuthors?: string[];
};

// A word, in which a closed quote keeps its spaces (`in:"Two words"`). An open one does only
// after `in:`, where a title is being typed; anywhere else (`27" monitor #buy`) it is a
// character, so it can't swallow the operators after it.
const TOKEN = /(?:[^\s"]+|"[^"]*"|(?<=(?:^|\s)in:)"[^"]*$|")+/gi;

/** Each word of `q` and where it starts and ends. */
export const tokenSpans = (q: string) =>
  [...q.matchAll(TOKEN)].map((m) => ({ start: m.index, end: m.index + m[0].length, text: m[0] }));

export const tokens = (q: string) => tokenSpans(q).map((t) => t.text);

const unquote = (value: string) => value.replace(/"/g, "");

/** The tag patterns of `#a|#b`, lowercased; empty for a half-typed `#` or `#|`. */
const tagPatterns = (token: string) =>
  token
    .toLowerCase()
    .split("|")
    .map((part) => (part.startsWith("#") ? part.slice(1) : part))
    .filter(Boolean);

const isPrefix = (pattern: string) => pattern.endsWith("*");

export function parseQuery(q: string): ParsedQuery {
  const words: string[] = [];
  const tags: string[] = [];
  const anyTags: string[][] = [];
  const notTags: string[] = [];
  const notKinds: string[] = [];
  const notAuthors: string[] = [];
  let kind: string | undefined;
  let author: string | undefined;
  let page: string | undefined;
  for (const token of tokens(q)) {
    const lower = token.toLowerCase();
    // A bare `#`, `-` or `kind:` is a half-typed operator, not a search word.
    if (lower.startsWith("kind:")) kind = lower.slice(5) || kind;
    else if (lower.startsWith("author:")) author = lower.slice(7) || author;
    else if (lower.startsWith("in:")) page = unquote(token.slice(3)) || page;
    else if (token.startsWith("#")) {
      const patterns = tagPatterns(token);
      // `#a|` is a group still being typed, not the plain tag a tag chip would toggle.
      if (patterns.length === 1 && !isPrefix(patterns[0]!) && !token.includes("|"))
        tags.push(patterns[0]!);
      else if (patterns.length) anyTags.push(patterns);
    } else if (lower.startsWith("-kind:")) {
      if (lower.length > 6) notKinds.push(lower.slice(6));
    } else if (lower.startsWith("-author:")) {
      if (lower.length > 8) notAuthors.push(lower.slice(8));
    } else if (token.startsWith("-#")) notTags.push(...tagPatterns(token.slice(1)));
    else if (token !== "-") words.push(token);
  }
  return {
    text: words.join(" "),
    ...(kind && { kind }),
    ...(author && { author }),
    tags,
    ...(page && { in: page }),
    ...(anyTags.length > 0 && { anyTags }),
    ...(notTags.length > 0 && { notTags }),
    ...(notKinds.length > 0 && { notKinds }),
    ...(notAuthors.length > 0 && { notAuthors }),
  };
}

export const hasToken = (q: string, token: string) =>
  tokens(q).some((t) => t.toLowerCase() === token.toLowerCase());

/** `q` without `token` (ignoring case), the rest kept in order. */
export const removeToken = (q: string, token: string) =>
  tokens(q)
    .filter((t) => t.toLowerCase() !== token.toLowerCase())
    .join(" ");

export function toggleToken(q: string, token: string): string {
  return hasToken(q, token) ? removeToken(q, token) : [...tokens(q), token].join(" ");
}

/** The value of an operator such as `kind` in `q`, or "" when it isn't there. */
export const operatorValue = (q: string, name: "kind" | "author") => parseQuery(q)[name] ?? "";

/**
 * Sets `name:value` in `q`, replacing any earlier one; an empty value clears it. Unlike a tag,
 * an operator has one value, so its chips behave like a radio group.
 */
export function setOperator(q: string, name: "kind" | "author", value: string): string {
  const prefix = `${name}:`;
  const rest = tokens(q).filter((t) => !t.toLowerCase().startsWith(prefix));
  return (value ? [...rest, prefix + value] : rest).join(" ");
}
