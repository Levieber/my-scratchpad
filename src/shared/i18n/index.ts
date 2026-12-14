// The texts of each language, for what a person reads in their own.
import type { ImportFailure } from "@/shared/archive";
import { ERROR_MESSAGES, isErrorCode } from "@/shared/errors";
import { IMPORT_PARTS, PIN_FAILURES } from "@/shared/import-parts";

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

const REPEATS = new Set<string>(Object.values(PIN_FAILURES));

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
  // Two codes are worded for one item here: their own texts speak of the file, or say to unpin.
  if (error === "invalidImport") return `${item}: ${t.web.transfer.badItem}: ${f.message}`;
  if (error === "pinLimit") return `${item}: ${t.web.transfer.pinsFull}`;
  const message = REPEATS.has(f.message) ? "" : f.message;
  return `${item}: ${wordError(t, { code: error, message })}`;
};
