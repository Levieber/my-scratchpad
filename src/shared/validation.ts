// What to tell someone whose note didn't decode: the API's 400 and `pad import` report these.
import type * as Schema from "effect/Schema";
import type * as SchemaIssue from "effect/SchemaIssue";

import { isRuleName, type RuleName, RULES, sayRule } from "./rules";

const findField = (issue: SchemaIssue.Issue): string | undefined => {
  if (issue._tag === "Pointer") return String(issue.path[0]);
  if (issue._tag === "Composite") return findField(issue.issues[0]);
  return undefined;
};

/** The top-level field a decoding failure is about, or undefined when the value isn't an object. */
export function failedField(error: Schema.SchemaError): string | undefined {
  return findField(error.issue);
}

/** The rule a decoding failure of an input breaks: its field's, when the field has one. */
export const inputRule = (error: Schema.SchemaError): RuleName => {
  const field = failedField(error);
  return isRuleName(field) ? field : "notAnObject";
};

/** A failure to decode a note input, as the sentence the API and `pad import` report. */
export const inputProblem = (error: Schema.SchemaError) => sayRule(RULES, inputRule(error));
