import { KIND_NAMES } from "@/shared/kinds";
import { tokenSpans } from "@/shared/query";

import type { Tag } from "./api";
import { matchTags } from "./listing";

export type PageChoice = { id: string; title: string };

export type Suggestion = {
  /** The operator as it will read in the box, or a page's title. */
  label: string;
  detail?: string;
  count?: string;
  /** The whole query once it's picked, and where the caret goes in it. */
  next: string;
  caret: number;
  /** Half an operator (`kind:`): the list stays open for its value. */
  more: boolean;
  /** A page, shown by its title rather than as an operator. */
  page?: true;
};

const LIMIT = 8;

/**
 * The word the caret is in or just after, and where it starts and ends in `q`, read as the
 * search reads words (`in:"Two words"` is one); an empty one at the caret between words.
 */
export const tokenAt = (q: string, caret: number) =>
  tokenSpans(q).find((t) => t.start <= caret && caret <= t.end) ?? {
    start: caret,
    end: caret,
    text: "",
  };

/** Each tag prefix (`status:`) and its values, most used first, as the API sorts tags. */
export function tagPrefixes(tags: Tag[]): Map<string, Tag[]> {
  const prefixes = new Map<string, Tag[]>();
  for (const t of tags) {
    const colon = t.tag.indexOf(":");
    if (colon < 1) continue;
    const prefix = t.tag.slice(0, colon + 1);
    prefixes.set(prefix, [...(prefixes.get(prefix) ?? []), t]);
  }
  return prefixes;
}

const plural = (n: number) => `${n} value${n === 1 ? "" : "s"}`;

/** The operator names a plain word may be starting, and what each does. */
const OPERATORS: [string, string][] = [
  ["in:", "under a page, at any depth"],
  ["kind:", "one kind"],
  ["author:", "who wrote it"],
];
const EXCLUSIONS: [string, string][] = [
  ["-#", "without a tag"],
  ["-kind:", "without a kind"],
  ["-author:", "without an author"],
];

function candidates(
  q: string,
  caret: number,
  data: { tags: Tag[]; pages: PageChoice[] },
): Suggestion[] {
  const token = tokenAt(q, caret);
  const pick = (insert: string, more: boolean) => {
    const before = q.slice(0, token.start) + insert + (more ? "" : " ");
    const rest = q.slice(token.end).trimStart();
    return { next: before + rest, caret: before.length, more };
  };
  const text = token.text;
  const neg = text.startsWith("-") ? "-" : "";
  const body = text.slice(neg.length);
  const lower = body.toLowerCase();

  if (body.startsWith("#")) {
    const head = body.slice(0, body.lastIndexOf("|") + 1);
    const typed = body.slice(head.length).replace(/^#/, "").toLowerCase();
    const tag = (value: string, extra: Partial<Suggestion>): Suggestion => ({
      label: `${neg}${head}#${value}`,
      ...extra,
      ...pick(`${neg}${head}#${value}`, false),
    });
    const prefixes = tagPrefixes(data.tags);
    const values = prefixes.get(typed);
    if (values) {
      return [
        tag(`${typed}*`, { detail: "any value of a tag prefix", count: plural(values.length) }),
        ...values.map((v) => tag(v.tag, { count: String(v.count) })),
      ];
    }
    const anyOf = [...prefixes]
      .filter(([prefix]) => prefix.startsWith(typed))
      .map(([prefix, vals]) =>
        tag(`${prefix}*`, { detail: "any value of a tag prefix", count: plural(vals.length) }),
      );
    const exact = matchTags(data.tags, typed).map((t) =>
      tag(t.tag, { count: String(t.count), ...(neg && { detail: "without this tag" }) }),
    );
    return [...anyOf, ...exact].slice(0, LIMIT);
  }

  if (lower.startsWith("in:")) {
    if (neg) return [];
    const typed = body.slice(3).replace(/"/g, "").trim().toLowerCase();
    const starting = data.pages.filter((p) => p.title.toLowerCase().startsWith(typed));
    const holding = data.pages.filter(
      (p) => !starting.includes(p) && p.title.toLowerCase().includes(typed),
    );
    return [...starting, ...holding]
      .slice(0, LIMIT)
      .map((p) => ({ label: p.title, detail: "page", page: true, ...pick(`in:${p.id}`, false) }));
  }

  for (const [name, values] of [
    ["kind:", KIND_NAMES],
    ["author:", ["human", "agent"]],
  ] as const) {
    if (!lower.startsWith(name)) continue;
    return values
      .filter((v) => v.startsWith(lower.slice(name.length)))
      .map((v) => ({ label: `${neg}${name}${v}`, ...pick(`${neg}${name}${v}`, false) }));
  }

  if (!text) return [];
  return (neg ? EXCLUSIONS : OPERATORS)
    .filter(([op]) => op.startsWith(text.toLowerCase()) && op !== text)
    .map(([op, detail]) => ({ label: op, detail, ...pick(op, true) }));
}

/**
 * What the word at the caret could become: a tag prefix's values with their counts, tags, pages
 * for `in:`, kinds and authors, or the operators its first letters start. Picking one replaces
 * that word, so an operator typed in the middle of a query is completed in place.
 */
export function suggest(
  q: string,
  caret: number,
  data: { tags: Tag[]; pages: PageChoice[] },
): Suggestion[] {
  // What is typed already is no suggestion: offering it would only cover what is under the box.
  const typed = tokenAt(q, caret).text.toLowerCase();
  return candidates(q, caret, data).filter((s) => s.page || s.label.toLowerCase() !== typed);
}
