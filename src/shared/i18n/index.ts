// The texts of each language, for what a person reads in their own.
import type { ImportFailure } from "@/shared/archive";
import { isErrorCode } from "@/shared/errors";
import { IMPORT_PARTS } from "@/shared/import-parts";
import { isRuleName, wordRule } from "@/shared/rules";

import { type Dictionary, en } from "./en";
import { ptBR } from "./pt-BR";

export type Lang = Dictionary["lang"];
export { type Dictionary, en, ptBR };

export const DICTIONARIES: Record<Lang, Dictionary> = { en, "pt-BR": ptBR };

/**
 * An error of the API in `t`'s language: the rule it names, else its code's words. The server's
 * English is never added to a translation. A code this build doesn't know keeps its message.
 */
export const wordError = (
  t: Dictionary,
  e: {
    code?: string | undefined;
    message: string;
    rule?: string | undefined;
    params?: readonly string[] | undefined;
    within?: readonly string[] | undefined;
  },
) => {
  const { code, rule, message, ...named } = e;
  if (t.lang === "en") return message;
  if (isRuleName(rule)) return wordRule(t.rules, { ...named, rule });
  return isErrorCode(code) ? t.errors[code] : message;
};

/**
 * A line of an import's `failed` in `t`'s language: the item from `part` and `position` or `id`,
 * the reason as `wordError` words it. An older server says neither, and a newer one may name a part
 * this build doesn't know: their words stay.
 */
export const wordImportFailure = (
  t: Dictionary,
  f: Pick<ImportFailure, "item" | "message"> & Partial<ImportFailure>,
) => {
  const { part, error } = f;
  if (t.lang === "en" || !part || !IMPORT_PARTS.includes(part) || !error)
    return `${f.item}: ${f.message}`;
  const item = t.web.transfer.failedItem(part, f.id ?? f.position);
  return `${item}: ${wordError(t, { ...f, code: error })}`;
};
