// What a dictionary is made of.
import type { Dictionary } from "./en";

export type Lang = "en" | "pt-BR";

/** A text's forms by plural category, `{n}` standing for the count. */
export type Plural = Partial<Record<Intl.LDMLPluralRule, string>> & { other: string };

/** A text not worded yet: whoever shows it says in which language. */
export type Text = (t: Dictionary) => string;
