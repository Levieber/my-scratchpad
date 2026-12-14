// The texts of each language, for what a person reads in their own.
import type { ImportFailure, ImportPart } from "@/shared/archive";
import { ERROR_MESSAGES, isErrorCode } from "@/shared/errors";

import { type Dictionary, en } from "./en";
import { ptBR } from "./pt-BR";

export type Lang = Dictionary["lang"];
export { type Dictionary, en, ptBR };

export const DICTIONARIES: Record<Lang, Dictionary> = { en, "pt-BR": ptBR };

/**
 * An error of the API in `t`'s language, worded from its code; a message saying more than the
 * code's own follows in English. A code this build doesn't know keeps the server's message.
 */
export const wordError = (t: Dictionary, e: { code?: string | undefined; message: string }) => {
  const { code } = e;
  if (t.lang === "en" || !isErrorCode(code)) return e.message;
  const said = t.errors[code];
  return !e.message || e.message === ERROR_MESSAGES[code] ? said : `${said}: ${e.message}`;
};

// Codes whose message in an import says no more than the code does, in other words than its own.
const PLAIN = new Set(["noteNotFound", "pinLimit"]);

const PARTS: Record<ImportPart, true> = {
  note: true,
  view: true,
  pin: true,
  activity: true,
  parent: true,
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
  if (t.lang === "en" || !part || !Object.hasOwn(PARTS, part) || !error)
    return `${f.item}: ${f.message}`;
  const item = t.web.transfer.failedItem(part, f.id ?? f.position);
  const message = PLAIN.has(error) ? "" : f.message;
  return `${item}: ${wordError(t, { code: error, message })}`;
};
