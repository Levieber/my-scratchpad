// The texts of each language, for what a person reads in their own.
import { ERROR_MESSAGES } from "@/shared/errors";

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
  const known = e.code !== undefined && Object.hasOwn(ERROR_MESSAGES, e.code);
  if (t.lang === "en" || !known) return e.message;
  const code = e.code as keyof typeof ERROR_MESSAGES;
  const said = t.errors[code];
  return !e.message || e.message === ERROR_MESSAGES[code] ? said : `${said}: ${e.message}`;
};
