// The texts of each language, for what a person reads in their own.
import type { ImportFailure } from "@/shared/archive";
import { ERROR_MESSAGES, isErrorCode } from "@/shared/errors";
import { IMPORT_PARTS } from "@/shared/import-parts";
import { isRuleName, sayRule } from "@/shared/rules";

import { type Dictionary, en } from "./en";
import { ptBR } from "./pt-BR";

export type Lang = Dictionary["lang"];
export { type Dictionary, en, ptBR };

export const DICTIONARIES: Record<Lang, Dictionary> = { en, "pt-BR": ptBR };

/**
 * An error of the API in `t`'s language: the rule it names, else its code's words, a message
 * saying more than the code's own following in English. A code this build doesn't know keeps the
 * server's message.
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
  const { code, rule } = e;
  if (t.lang === "en") return e.message;
  if (isRuleName(rule)) return sayRule(t.rules, rule, e.params);
  if (!isErrorCode(code)) return e.message;
  const said = t.errors[code];
  return !e.message || e.message === ERROR_MESSAGES[code] ? said : `${said}: ${e.message}`;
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
