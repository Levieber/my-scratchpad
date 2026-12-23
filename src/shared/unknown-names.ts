import { among, clip } from "./closest";
import type { Problem } from "./problems";

/** What someone sent under a name that isn't one of `known`: ignored, and told so. */
export const unknownNames = (
  given: Iterable<string>,
  known: readonly string[],
  what: "parameter" | "field" | "argument",
): Problem[] =>
  [...new Set(given)]
    .filter((name) => !known.includes(name))
    .map((name) => {
      const { hint, ...names } = among(name, known);
      const message = `There is no ${what} "${clip(name)}" here, so it is ignored.`;
      return {
        code: "requestUnknown",
        field: clip(name),
        message: known.length ? `${message} ${hint}` : message,
        ...names,
      };
    });
