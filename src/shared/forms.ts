// Forms in notes (`pad-form`): what a form asks, and how answers become a new note. Every client
// (the PWA, `pad form`, MCP) turns answers into a note here, so an entry is the same wherever it
// was written. An entry is an ordinary note: values a view can sort and total become property
// tags (`amount:brl-42.50`), free text goes into the body, since a tag can't hold it.
import { sameTitle } from "./links";
import { readValue } from "./properties";
import { parseQuery } from "./query";
import { normTags } from "./tags";
import { deriveTitle } from "./title";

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

export type FormIssue = { field: string; message: string };

export type FormEntry = { title: string; tags: string[]; body: string };

export type FormResult = { ok: true; entry: FormEntry } | { ok: false; errors: FormIssue[] };

/** A property's name: what a tag can carry before its `:`. */
export const FIELD_NAME = /^[a-z][a-z0-9_-]*$/;

/** A choice becomes a tag's value, which holds no blanks or commas. */
export const CHOICE_VALUE = /^[^\s,:]+$/;

const NUMBER = /^-?\d+(?:\.\d+)?$/;
const MONEY = /^([a-z]{3})-(-?\d+(?:\.\d+)?)$/;
const EMAIL = /^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/;

/** What a field holds before anyone types: its default, `today` read as the day given. */
export const defaultAnswer = (field: FormField, today: string): string =>
  field.default === "today" && field.type === "date" ? today : (field.default ?? "");

/** Every field's starting answer, for a form shown empty. */
export const defaultAnswers = (form: PadFormData, today: string): Record<string, string> =>
  Object.fromEntries(form.fields.map((f) => [f.name, defaultAnswer(f, today)]));

const fail = (message: string) => ({ ok: false as const, message });

/** The tag value of an answer, or why it can't be one. */
function tagValue(
  field: FormField,
  answer: string,
): { ok: true; value: string } | { ok: false; message: string } {
  const text = answer.trim();
  if (field.type === "number")
    return NUMBER.test(text) ? { ok: true, value: text } : fail("Enter a number, like 42.5");
  if (field.type === "money") {
    const lower = text.toLowerCase();
    if (MONEY.test(lower) && readValue(lower).type === "money") return { ok: true, value: lower };
    if (NUMBER.test(text) && field.currency)
      return { ok: true, value: `${field.currency}-${text}` };
    if (NUMBER.test(text)) return fail("Write the currency too, like brl-42.50");
    return fail("Enter an amount, like 42.50 or brl-42.50");
  }
  if (field.type === "date")
    return readValue(text).type === "date"
      ? { ok: true, value: text }
      : fail("Enter a date as YYYY-MM-DD");
  if (field.type === "choice") {
    const found = field.choices?.find((c) => c.toLowerCase() === text.toLowerCase());
    return found
      ? { ok: true, value: found.toLowerCase() }
      : fail(`Choose one of ${(field.choices ?? []).join(", ")}`);
  }
  return field.type === "email" && EMAIL.test(text)
    ? { ok: true, value: text.toLowerCase() }
    : fail("Enter an email address");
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
    if (!known.has(name)) errors.push({ field: name, message: "The form has no such field" });

  const tags = [...form.tags];
  const lines: string[] = [];
  let title: string | undefined;
  for (const field of form.fields) {
    const given = (answers[field.name] ?? "").trim();
    const answer = given || defaultAnswer(field, today).trim();
    if (!answer) {
      if (field.required) errors.push({ field: field.name, message: "Required" });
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
    if (!value.ok) errors.push({ field: field.name, message: value.message });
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
 * The search that finds every note titled `name`: its words alone, since a `#`, `author:` or
 * `in:` in a title would be read as an operator. `pageFor` then keeps the exact titles.
 */
export const titleSearch = (name: string) => parseQuery(name).text;

/**
 * The page entries go under: the note holding the form for `this`, otherwise the note whose id
 * `into` is (`byId`) or the one live note titled `into` (`byTitle`, the notes a search for it found).
 */
export function pageFor(
  into: string,
  host: string,
  byId: Page | null,
  byTitle: readonly Page[],
): { ok: true; id: string } | { ok: false; reason: "ambiguous" | "none"; message: string } {
  if (into === "this") return { ok: true, id: host };
  if (byId) return { ok: true, id: byId.id };
  const named = byTitle.filter((p) => sameTitle(p.title, into));
  if (named.length === 1) return { ok: true, id: named[0]!.id };
  return {
    ok: false,
    reason: named.length ? "ambiguous" : "none",
    message: named.length
      ? `Several notes are titled “${into}”: use its id as into`
      : `No note is titled “${into}”`,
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
