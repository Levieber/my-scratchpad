// What to tell someone whose note didn't decode: the API's 400 and `pad import` report these.
import type * as Schema from "effect/Schema";
import type * as SchemaIssue from "effect/SchemaIssue";

import { isRuleName, type RuleName } from "./rules";

const findField = (issue: SchemaIssue.Issue): string | undefined => {
  if (issue._tag === "Pointer") return String(issue.path[0]);
  if (issue._tag === "Composite") return findField(issue.issues[0]);
  return undefined;
};

/** The top-level field a decoding failure is about, or undefined when the value isn't an object. */
export function failedField(error: Schema.SchemaError): string | undefined {
  return findField(error.issue);
}

const allFields = (issue: SchemaIssue.Issue): string[] =>
  issue._tag === "Pointer"
    ? [String(issue.path[0])]
    : issue._tag === "Composite"
      ? issue.issues.flatMap(allFields)
      : [];

/** Every top-level field that is wrong, once each, when decoding looked for all of them. */
export const failedFields = (error: Schema.SchemaError) => [...new Set(allFields(error.issue))];

/** The rule a field of an input breaks when it doesn't decode. */
export const fieldRule = (field: string | undefined): RuleName =>
  isRuleName(field) ? field : "notAnObject";

/** The rule a decoding failure of an input breaks: its field's, when the field has one. */
export const inputRule = (error: Schema.SchemaError) => fieldRule(failedField(error));
