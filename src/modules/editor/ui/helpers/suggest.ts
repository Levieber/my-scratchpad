import type { Tag } from "@/app/ui/helpers/api";
import { matching, matchTags } from "@/modules/notes/ui/helpers/listing";
import { tokenSpans } from "@/modules/search/domain/query";
import { t } from "@/shared/ui/helpers/lang";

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
  tokenSpans(q).find((x) => x.start <= caret && caret <= x.end) ?? {
    start: caret,
    end: caret,
    text: "",
  };

/** Each tag prefix (`status:`) and its values, most used first, as the API sorts tags. */
export function tagPrefixes(tags: Tag[]): Map<string, Tag[]> {
  const prefixes = new Map<string, Tag[]>();
  for (const x of tags) {
    const colon = x.tag.indexOf(":");
    if (colon < 1) continue;
    const prefix = x.tag.slice(0, colon + 1);
    prefixes.set(prefix, [...(prefixes.get(prefix) ?? []), x]);
  }
  return prefixes;
}

/** The operator names a plain word may be starting, and what each does. */
const OPERATORS: [string, string][] = [
  ["in:", t.query.underPage],
  ["author:", t.query.whoWrote],
  ["client:", t.query.whichClient],
  ["caller:", t.query.whichCaller],
  ["model:", t.query.whichModel],
];
const EXCLUSIONS: [string, string][] = [
  ["-#", t.query.withoutTag],
  ["-author:", t.query.withoutAuthor],
  ["-client:", t.query.withoutClient],
  ["-caller:", t.query.withoutCaller],
  ["-model:", t.query.withoutModel],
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
        tag(`${typed}*`, { detail: t.query.anyValue, count: t.query.valueCount(values.length) }),
        ...values.map((v) => tag(v.tag, { count: String(v.count) })),
      ];
    }
    const anyOf = [...prefixes]
      .filter(([prefix]) => prefix.startsWith(typed))
      .map(([prefix, vals]) =>
        tag(`${prefix}*`, { detail: t.query.anyValue, count: t.query.valueCount(vals.length) }),
      );
    const exact = matchTags(data.tags, typed).map((x) =>
      tag(x.tag, { count: String(x.count), ...(neg && { detail: t.query.withoutThisTag }) }),
    );
    return [...anyOf, ...exact].slice(0, LIMIT);
  }

  if (lower.startsWith("in:")) {
    if (neg) return [];
    const typed = body.slice(3).replace(/"/g, "");
    return matching(data.pages, typed, (p) => p.title)
      .slice(0, LIMIT)
      .map((p) => ({
        label: p.title,
        detail: t.query.page,
        page: true,
        ...pick(`in:${p.id}`, false),
      }));
  }

  for (const [name, values] of [
    ["author:", ["human", "agent"]],
    // The scratchpad's own; a connected app, a program or a model is whatever it is called.
    ["client:", ["pwa", "pad", "mcp"]],
    ["caller:", []],
    ["model:", []],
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
