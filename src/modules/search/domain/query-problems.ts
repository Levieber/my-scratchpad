import { kindNeedsTag } from "@/modules/notes/domain/reference";
import { isHalfCondition, parseCondition, RANGES } from "@/modules/properties/domain/properties";
// What is wrong with a search that runs all the same: a condition that can't be compared is read as
// a tag no note has, and an operator that isn't one as a word of the text, so both find nothing
// without a word. An operator still being typed (`#due<`, `author:`) isn't a mistake.
import { clip, closest } from "@/shared/domain/closest";
import type { Problem } from "@/shared/domain/problems";

import { tokenSpans } from "./query";

/** The operators that take a value; `in` is too short for a word near it to be one misspelled. */
const OPERATORS = ["author", "client", "caller", "model"];

const COMPARED = /^([^<>]*[^<>=-])(<=|>=|<|>)(.+)$/;
const CALL = /^([^()]+)\((.*)\)(<=|>=|<|>|=)?(.*)$/;

type Fault = Pick<Problem, "message" | "suggestion">;

const conditionFault = (pattern: string): Fault | undefined => {
  if (!pattern || pattern.endsWith("*") || isHalfCondition(pattern)) return undefined;
  const written = `"#${clip(pattern)}"`;
  const [, fn, , op] = CALL.exec(pattern) ?? [];
  if (fn && op && fn !== "abs")
    return {
      message: `${written} calls "${clip(fn)}", and abs() is the only function a search has.`,
    };
  if (parseCondition(pattern)) return undefined;
  if (fn && op)
    return {
      message: `${written} can't be compared: abs() takes a property and a number or an amount, such as #abs(amount)>=100.`,
    };
  const [, , , value] = COMPARED.exec(pattern) ?? [];
  if (value)
    return {
      message: `${written} finds nothing: "${clip(value)}" isn't a date, a number or an amount. Write one such as 2026-12-31, today, 7d, 100 or brl100.`,
    };
  // A word of its own is a value like any other, unless it is nearly a range's.
  const [, name, word] = /^([^:]+):((?:this|last)-.+)$/.exec(pattern) ?? [];
  const range = word && closest(word, RANGES, 2);
  return range
    ? {
        message: `${written} isn't a range of dates. Did you mean "#${clip(name!)}:${range}"?`,
        suggestion: `#${name}:${range}`,
      }
    : undefined;
};

const operatorFault = (word: string): Fault | undefined => {
  const [, minus = "", name, value] = /^(-?)([a-z]+):(.+)$/s.exec(word) ?? [];
  if (!name || !value || OPERATORS.includes(name) || name === "in") return undefined;
  if (name === "kind")
    return kindNeedsTag(value, minus !== "") === null
      ? {
          message: `"${clip(word)}" is ignored: a kind is a tag. Did you mean "${minus}#kind:${clip(value)}"?`,
          suggestion: `${minus}#kind:${value}`,
        }
      : undefined;
  if (name === "tag" || name === "tags")
    return {
      message: `"${clip(word)}" is searched as text: a tag is written with #. Did you mean "${minus}#${clip(value)}"?`,
      suggestion: `${minus}#${value}`,
    };
  const near = closest(name, OPERATORS);
  return near
    ? {
        message: `"${clip(word)}" is searched as text: there is no operator "${name}:". Did you mean "${near}:"?`,
        suggestion: `${minus}${near}:${value}`,
      }
    : undefined;
};

/** Everything wrong with a search, each with the character it starts at, from 1. */
export const queryProblems = (q: string): Problem[] =>
  tokenSpans(q).flatMap(({ text, start }): Problem[] => {
    const word = text.toLowerCase();
    const position = start + 1;
    if (!/^-?#/.test(word)) {
      const fault = operatorFault(word);
      return fault ? [{ code: "searchOperator", position, ...fault }] : [];
    }
    return word
      .replace(/^-/, "")
      .split("|")
      .flatMap((part): Problem[] => {
        const fault = conditionFault(part.replace(/^#/, ""));
        return fault ? [{ code: "searchCondition", position, ...fault }] : [];
      });
  });
