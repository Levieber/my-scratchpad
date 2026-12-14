// The language `pad` speaks, settled once: command and flag descriptions are built as the modules
// load, so it can't wait for a Config read.
import { DICTIONARIES, number, pickLang, sayError } from "@/shared/i18n";

export const t =
  DICTIONARIES[pickLang(process.env, () => Intl.DateTimeFormat().resolvedOptions().locale)];

export const count = (n: number) => number(t, n);

/** An error as `pad` prints it. */
export const said = (e: Parameters<typeof sayError>[1]) => sayError(t, e);
