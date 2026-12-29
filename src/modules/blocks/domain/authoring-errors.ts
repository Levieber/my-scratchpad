import type { FormulaError } from "@/modules/formulas/domain/formula";
import { among, clip } from "@/shared/domain/closest";
import type { Problem, ProblemCode } from "@/shared/domain/problems";

// What is wrong with what someone writes by hand: a block's TOML, or a formula. Writing those is
// choosing the advanced way, whose keys and functions are in English, so its errors
// are too, whole: never half a sentence in each language. The app's own controls write them right.
import type { ComponentError, ComponentName } from "./components";

/** The language of these texts, for the element that shows one (a screen reader's voice). */
export const AUTHORING_LANG = "en";

const CANT_READ: ReadonlySet<ProblemCode> = new Set([
  "blockSyntax",
  "fieldMissing",
  "fieldInvalid",
  "componentNested",
]);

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
      return `Item ${error.item}: a row can't hold "${clip(error.itemType)}". ${among(error.itemType, error.accepted).hint}`;
  }
};

/** Why a block can't be read. */
export const blockError = (error: ComponentError) =>
  error.kind !== "toml"
    ? describe(error)
    : error.unquotedHash
      ? 'In TOML, # starts a comment — quote values containing # (for example, query = "#todo").'
      : `Syntax error: ${error.detail}`;

/** A block shown as what is wrong with it. The lines are the block's own: the note's are in Write. */
export const unreadBlock = (name: ComponentName, errors: readonly ComponentError[]) => ({
  heading: `${name} block couldn't be parsed:`,
  reasons: errors.map((error) =>
    error.kind === "toml" && error.line
      ? `Line ${error.line}: ${blockError(error)}`
      : blockError(error),
  ),
});

/** Which block a problem is in, and where: whether it still shows is the first thing to know. */
export const problemHeading = (problem: Problem) => {
  const place = problem.line ? ` (line ${problem.line})` : "";
  return CANT_READ.has(problem.code)
    ? `${problem.component} block couldn't be parsed${place}:`
    : `${problem.component}${place}:`;
};

/** The first of the typed lines that doesn't read; `at` counts from 0. */
export const lineError = (at: number, { message, position }: FormulaError) =>
  `Line ${at + 1}, character ${position + 1}: ${message}`;
