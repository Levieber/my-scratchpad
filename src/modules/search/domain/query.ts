import { ORIGIN_FILTERS } from "@/modules/access/domain/author";
import { readsDay } from "@/modules/formulas/domain/formula";
import { kindNeedsTag, REFERENCE_TAG } from "@/modules/notes/domain/reference";
import { isHalfCondition, parseCondition, usesToday } from "@/modules/properties/domain/properties";
import { deviceTimeZone } from "@/shared/domain/time-zone";

/**
 * The search box's small language, shared by the server (which runs it) and the PWA (which edits
 * it when a chip is clicked or a suggestion picked). Every word that isn't an operator is
 * full-text search. The operators:
 *
 * - `author:<who>`: one author: `human`, `agent` (anyone who isn't the human) or an author's
 *   name, e.g. `author:claude` (which also finds its earlier names, access/domain/author.ts).
 * - `client:<name>`, `caller:<name>` and `model:<id>`: where the note was created from: the
 *   scratchpad client (`client:pwa`, `client:mcp`), the program that drove it
 *   (`caller:claude-code`) and the model it ran (`model:claude-opus-5-5`).
 * - `#tag`: every one must be on the note. `#status:*` matches any value of the prefix `status:`,
 *   and `#a|#b` either tag (a group may mix in a prefix: `#status:*|#urgent`).
 * - `#amount<0`, `#pages>=300`, `#due<2026-12-20`: a property's value compared (`<`, `<=`, `>`,
 *   `>=`) with a date, a number or money (properties/domain/properties.ts); a number fits money in any
 *   currency, money only its own. A date may be `today`, `7d` or `-7d` (days from today).
 *   `#abs(amount)>=100`, `#abs(amount)=20`: the magnitude of a number or money, sign aside (`abs` is
 *   the one function; `=` is allowed only with it; dates and text never match).
 *   `#date:this-week`, `this-month`, `last-month` and `this-year` match a date in that range.
 * - `in:<page>`: the notes under a page, at any depth; a page id, or a title (`in:"Two words"`),
 *   which names the page a link with that title opens.
 * - A leading `-` excludes: `-#tag`, `-#status:*`, `-author:human`, `-client:mcp`.
 * - `kind:` is retired (notes/domain/reference.ts) and read as the tag it became: `kind:reference` is
 *   `#reference`, `kind:note` is `-#reference`, and a leading `-` turns them round.
 */
export type ParsedQuery = {
  text: string;
  author?: string;
  client?: string;
  caller?: string;
  model?: string;
  /** Plain `#tag`s, the ones a tag chip shows pressed. */
  tags: string[];
  in?: string;
  /**
   * Every other tag condition: one of each group; a pattern ending in `*` is a prefix, and one
   * may be a property condition (properties/domain/properties.ts parseCondition).
   */
  anyTags?: string[][];
  notTags?: string[];
  notAuthors?: string[];
  notClients?: string[];
  notCallers?: string[];
  notModels?: string[];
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
export const tagPatterns = (token: string) =>
  token
    .toLowerCase()
    .split("|")
    .map((part) => (part.startsWith("#") ? part.slice(1) : part))
    .filter((part) => part && !isHalfCondition(part));

const isPrefix = (pattern: string) => pattern.endsWith("*");

/** The operators that name who or where from: one value each, and any number excluded. */
const NAMING = { author: "notAuthors", ...ORIGIN_FILTERS } as const;
type Naming = keyof typeof NAMING;

const namingOf = (token: string) => {
  const match = /^(-?)(author|client|caller|model):(.*)$/s.exec(token);
  return match && { excluded: match[1] === "-", name: match[2] as Naming, value: match[3]! };
};

export function parseQuery(q: string): ParsedQuery {
  const words: string[] = [];
  const tags: string[] = [];
  const anyTags: string[][] = [];
  const notTags: string[] = [];
  const named: Partial<Record<Naming, string>> = {};
  const excluded: Partial<Record<(typeof NAMING)[Naming], string[]>> = {};
  // A retired `kind:` is the tag it became, once, whichever way round it is written.
  const kind = (value: string, without: boolean) => {
    const needs = kindNeedsTag(value, without);
    const list = needs === null ? null : needs ? tags : notTags;
    if (list && !list.includes(REFERENCE_TAG)) list.push(REFERENCE_TAG);
  };
  let page: string | undefined;
  for (const token of tokens(q)) {
    const lower = token.toLowerCase();
    const naming = namingOf(lower);
    // A bare `#`, `-` or `kind:` is a half-typed operator, not a search word.
    if (lower.startsWith("kind:")) kind(lower.slice(5), false);
    else if (naming) {
      const { name, value } = naming;
      if (value && naming.excluded) (excluded[NAMING[name]] ??= []).push(value);
      else if (value) named[name] = value;
    } else if (lower.startsWith("in:")) page = unquote(token.slice(3)) || page;
    else if (token.startsWith("#")) {
      const patterns = tagPatterns(token);
      // `#a|` is a group still being typed, not the plain tag a tag chip would toggle.
      const plain = patterns[0] && !isPrefix(patterns[0]) && !parseCondition(patterns[0]);
      if (patterns.length === 1 && plain && !token.includes("|")) tags.push(patterns[0]!);
      else if (patterns.length) anyTags.push(patterns);
    } else if (lower.startsWith("-kind:")) kind(lower.slice(6), true);
    else if (token.startsWith("-#")) notTags.push(...tagPatterns(token.slice(1)));
    else if (token !== "-") words.push(token);
  }
  return {
    text: words.join(" "),
    ...named,
    tags,
    ...(page && { in: page }),
    ...(anyTags.length > 0 && { anyTags }),
    ...(notTags.length > 0 && { notTags }),
    ...excluded,
  };
}

/** Whether what a search finds changes with the day (`#due<today`, `#date:this-week`). */
export const isDayRelative = ({ anyTags = [], notTags = [] }: ParsedQuery) =>
  [...anyTags.flat(), ...notTags].some(usesToday);

/**
 * The `tz` a client sends with `q`, when what `q` finds, or what the formula and total `lines`
 * come to, depends on the day: `zone`, the one the person chose, or the device's.
 */
export const timeZoneFor = (q: string, zone = deviceTimeZone(), lines: readonly string[] = []) =>
  isDayRelative(parseQuery(q)) || readsDay(lines) ? zone : undefined;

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

/** The value of an operator such as `author` in `q`, or "" when it isn't there. */
export const operatorValue = (q: string, name: "author") => parseQuery(q)[name] ?? "";

/**
 * Sets `name:value` in `q`, replacing any earlier one; an empty value clears it. Unlike a tag,
 * an operator has one value, so its chips behave like a radio group.
 */
export function setOperator(q: string, name: "author", value: string): string {
  const prefix = `${name}:`;
  const rest = tokens(q).filter((t) => !t.toLowerCase().startsWith(prefix));
  return (value ? [...rest, prefix + value] : rest).join(" ");
}
