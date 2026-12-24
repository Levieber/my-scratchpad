// The texts of each language, for what a person reads in their own.
import type { ImportFailure } from "@/modules/data/domain/archive";
import { IMPORT_PARTS } from "@/modules/data/domain/import-parts";
import { isErrorCode } from "@/shared/domain/errors";
import { isUserRule, type Ruled, sayRule } from "@/shared/domain/rules";

import { type Dictionary, en } from "./en";
import type { Lang } from "./lang";
import { ptBR } from "./pt-BR";

export { type Dictionary, en, type Lang, ptBR };

export const DICTIONARIES: Record<Lang, Dictionary> = { en, "pt-BR": ptBR };

/** A text and the language it is in, for the element that shows it. */
export type Worded = { text: string; lang: Lang };

/** A refusal in `t`'s language, when a person can cause it; else its English. */
export const wordRule = (t: Dictionary, { rule, params, message }: Ruled) =>
  isUserRule(rule) ? sayRule(t.rules, rule, params) : message;

/**
 * An error of the API in one language, never a translation with English after it. In `t`'s: the
 * rule a person can break, else the words of the code. A formula's stays whole in English, as
 * anything written by hand (blocks/domain/authoring-errors.ts), and so does a code this build doesn't know.
 */
export const wordError = (
  t: Dictionary,
  e: {
    code?: string | undefined;
    message: string;
    rule?: string | undefined;
    params?: readonly string[] | undefined;
  },
) => {
  const { code, rule, message, params } = e;
  if (t.lang === "en" || code === "invalidFormula") return message;
  if (isUserRule(rule)) return sayRule(t.rules, rule, params);
  return isErrorCode(code) ? t.errors[code] : message;
};

/**
 * A line of an import's `failed`: in `t`'s language when a person can cause it, the item from
 * `part` and `position` or `id`. Else the file was written by hand, or by a server this build
 * doesn't know: the line stays whole in English, which names the field.
 */
export const wordImportFailure = (
  t: Dictionary,
  f: Pick<ImportFailure, "item" | "message"> & Partial<ImportFailure>,
): Worded => {
  const { part, rule } = f;
  if (t.lang === "en" || !part || !IMPORT_PARTS.includes(part) || !isUserRule(rule))
    return { text: `${f.item}: ${f.message}`, lang: "en" };
  const item = t.web.transfer.failedItem(part, f.id ?? f.position);
  return { text: `${item}: ${sayRule(t.rules, rule, f.params)}`, lang: t.lang };
};
