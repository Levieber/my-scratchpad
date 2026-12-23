// What is wrong with what someone writes by hand: a block's TOML, or a formula. Writing those is
// choosing the advanced way, whose keys and functions are in English, so its errors
// are too, whole: never half a sentence in each language. The app's own controls write them right.
import type { ComponentError, ComponentName } from "./components";
import type { FormulaError } from "./formula";

/** The language of these texts, for the element that shows one (a screen reader's voice). */
export const AUTHORING_LANG = "en";

const describe = (error: Exclude<ComponentError, { kind: "toml" }>): string => {
  const item = "item" in error && error.item ? `Item ${error.item}` : null;
  switch (error.kind) {
    case "missingField":
      return item
        ? `${item} is missing "${error.field}".`
        : `Missing required field "${error.field}".`;
    case "missingOneOf":
      return `${item ? `${item} needs` : "Needs"} "${error.fields[0]}" or "${error.fields[1]}".`;
    case "invalidField":
      return `${item ? `${item} has an invalid` : "Invalid"} "${error.field}": expected ${error.expected}.`;
    case "emptyItems":
      return "Needs at least one [[items]] entry.";
    case "nestedRow":
      return `Item ${error.item}: pad-row can't nest another pad-row.`;
    case "unknownItemType":
    default:
      return `Item ${error.item}: unknown component "${error.itemType}".`;
  }
};

/** Which block couldn't be read, at which line of the note or the block, and why. */
export const blockError = (name: ComponentName, error: ComponentError, line?: number) => ({
  heading: `${name} block couldn't be parsed${line ? ` (line ${line})` : ""}:`,
  reason:
    error.kind !== "toml"
      ? describe(error)
      : error.unquotedHash
        ? 'In TOML, # starts a comment — quote values containing # (for example, query = "#todo").'
        : `Syntax error: ${error.detail}`,
});

/** The first of the typed lines that doesn't read; `at` counts from 0. */
export const lineError = (at: number, { message, position }: FormulaError) =>
  `Line ${at + 1}, character ${position + 1}: ${message}`;
