// Forms in notes (`pad-form`): what a form asks, and how answers become a new note. Every client
// (the PWA, `pad form`, MCP) turns answers into a note here, so an entry is the same wherever it
// was written. An entry is an ordinary note: values a view can sort and total become property
// tags (`amount:brl-42.50`), free text goes into the body, since a tag can't hold it.
import { sameTitle } from "@/modules/notes/domain/links";
import { deriveTitle } from "@/modules/notes/domain/title";
import { joinMoney, readValue, splitMoney } from "@/modules/properties/domain/properties";
import { normTags } from "@/modules/properties/domain/tags";
import { type Ruled, type RuleName, ruled } from "@/shared/domain/rules";

export const FORM_FIELD_TYPES = [
  "text",
  "long",
  "number",
  "money",
  "date",
  "choice",
  "email",
] as const;

export type FormFieldType = (typeof FORM_FIELD_TYPES)[number];

export type FormField = {
  /** The property's name for tag types; the key of an answer. */
  name: string;
  label: string;
  type: FormFieldType;
  required: boolean;
  /** `"today"` for a date is the day it is submitted. */
  default?: string;
  /** The values of a `choice`. */
  choices?: string[];
  /** The currency a `money` answer without one is in (`brl`). */
  currency?: string;
};

export type PadFormData = {
  /** `this` (under the note holding the form), or a page's id or title. */
  into: string;
  /** Added to every entry. */
  tags: string[];
  /** The field whose answer is the entry's title. */
  title?: string;
  button?: string;
  fields: FormField[];
};

/** What is wrong with an answer, for each client to say in its language. */
export type FormIssue = Ruled & { field: string };

export type FormEntry = { title: string; tags: string[]; body: string };

export type FormResult = { ok: true; entry: FormEntry } | { ok: false; errors: FormIssue[] };

/** A property's name: what a tag can carry before its `:`. */
export const FIELD_NAME = /^[a-z][a-z0-9_-]*$/;

/** A choice becomes a tag's value, which holds no blanks or commas. */
export const CHOICE_VALUE = /^[^\s,:]+$/;

const NUMBER = /^-?\d+(?:\.\d+)?$/;
const EMAIL = /^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/;

/** What a field holds before anyone types: its default, `today` read as the day given. */
export const defaultAnswer = (field: FormField, today: string): string =>
  field.default === "today" && field.type === "date" ? today : (field.default ?? "");

/**
 * Every field's starting answer, for a form shown empty. A plain money default gets the field's
 * currency, else the `currency` given, so what is sent is what the form shows.
 */
export const defaultAnswers = (
  form: PadFormData,
  today: string,
  currency: string,
): Record<string, string> =>
  Object.fromEntries(
    form.fields.map((f) => {
      const answer = defaultAnswer(f, today);
      if (f.type !== "money") return [f.name, answer];
      const money = splitMoney(answer, f.currency ?? currency);
      return [f.name, joinMoney(money.currency, money.amount)];
    }),
  );

const fail = (rule: RuleName, ...params: string[]) => ({
  ok: false as const,
  said: ruled(rule, ...params),
});

/** The tag value of an answer, or why it can't be one. */
function tagValue(
  field: FormField,
  answer: string,
): { ok: true; value: string } | { ok: false; said: Ruled } {
  const text = answer.trim();
  if (field.type === "number")
    return NUMBER.test(text) ? { ok: true, value: text } : fail("formNumber");
  if (field.type === "money") {
    const lower = text.toLowerCase();
    if (readValue(lower).type === "money") return { ok: true, value: lower };
    if (NUMBER.test(text) && field.currency) return { ok: true, value: `${field.currency}${text}` };
    if (NUMBER.test(text)) return fail("formCurrency");
    return fail("formAmount");
  }
  if (field.type === "date")
    return readValue(text).type === "date" ? { ok: true, value: text } : fail("formDate");
  if (field.type === "choice") {
    const found = field.choices?.find((c) => c.toLowerCase() === text.toLowerCase());
    return found
      ? { ok: true, value: found.toLowerCase() }
      : fail("formChoice", ...(field.choices ?? []));
  }
  return field.type === "email" && EMAIL.test(text)
    ? { ok: true, value: text.toLowerCase() }
    : fail("formEmail");
}

/**
 * The note an answer set makes, or each field that is wrong. A blank answer to an optional field
 * leaves it out; an answer to no field of the form is an error, so a typo isn't dropped silently.
 */
export function formEntry(
  form: PadFormData,
  answers: Readonly<Record<string, string>>,
  today: string,
): FormResult {
  const errors: FormIssue[] = [];
  const known = new Set(form.fields.map((f) => f.name));
  for (const name of Object.keys(answers))
    if (!known.has(name)) errors.push({ field: name, ...ruled("formUnknownField") });

  const tags = [...form.tags];
  const lines: string[] = [];
  let title: string | undefined;
  for (const field of form.fields) {
    const given = (answers[field.name] ?? "").trim();
    const answer = given || defaultAnswer(field, today).trim();
    if (!answer) {
      if (field.required) errors.push({ field: field.name, ...ruled("formRequired") });
      continue;
    }
    if (field.type === "text" || field.type === "long") {
      if (field.name === form.title) title = answer.split("\n")[0]!.trim();
      else
        lines.push(
          `**${field.label}:** ${field.type === "long" ? answer.replace(/\r?\n/g, "  \n") : answer.replace(/\s*\r?\n\s*/g, " ")}`,
        );
      continue;
    }
    const value = tagValue(field, answer);
    if (!value.ok) errors.push({ field: field.name, ...value.said });
    else tags.push(`${field.name}:${value.value}`);
  }
  if (errors.length) return { ok: false, errors };
  const body = lines.join("\n\n");
  return {
    ok: true,
    entry: { title: title ?? deriveTitle(body || tags.join(" ")), tags: normTags(tags), body },
  };
}

type Page = { id: string; title: string };

/**
 * The live note a name is the id of, the live notes titled it, and the one a `[[link]]` to it opens
 * (notes/domain/links.ts, `noteLinked`), which an older server leaves out.
 */
export type NamedPages = { byId: Page | null; byTitle: Page[]; link?: Page | null | undefined };

/**
 * The page entries go under: the note holding the form for `this`, otherwise the note whose id
 * `into` is (`byId`) or the one live note titled `into` (`byTitle`, as `GET /api/notes/named` answers them).
 */
export function pageFor(
  into: string,
  host: string,
  byId: Page | null,
  byTitle: readonly Page[],
): { ok: true; id: string } | (Ruled & { ok: false; reason: "ambiguous" | "none" }) {
  if (into === "this") return { ok: true, id: host };
  if (byId) return { ok: true, id: byId.id };
  const named = byTitle.filter((p) => sameTitle(p.title, into));
  if (named.length === 1) return { ok: true, id: named[0]!.id };
  return {
    ok: false,
    reason: named.length ? "ambiguous" : "none",
    ...ruled(named.length ? "formPageAmbiguous" : "noteUntitled", into),
  };
}

/**
 * A starter `pad-form` block for a person to change: one required text field that titles each
 * entry. `into` is `this` or a page's id, so the page is picked, not typed.
 */
export const formTemplate = (into: string): string =>
  [
    "```pad-form",
    `into = ${JSON.stringify(into)}`,
    'title = "title"',
    "",
    "[[field]]",
    'name = "title"',
    'label = "Title"',
    'type = "text"',
    "required = true",
    "```",
  ].join("\n");
