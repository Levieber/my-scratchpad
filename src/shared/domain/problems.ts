// What is wrong with something accepted all the same: a note is saved whatever its text holds, so
// its mistakes are told beside it, in one shape for every client.

export const PROBLEMS = {
  blockSyntax: "The block isn't valid TOML",
  fieldMissing: "A field the block needs isn't there",
  fieldInvalid: "A field has a value that can't be read",
  fieldUnknown: "The component has no such field, so it is ignored",
  fieldIgnored: "A field has a value that reads but isn't used as written",
  componentUnknown: "No component has this name, so the block shows as code",
  componentVersion: "The component has no such version, so the block shows as code",
  componentNested: "The component can't be inside this one",
  scheduleMissing: "A recurring template has only one of `every:` and `next:`, so no note is made",
  scheduleInvalid: "A property of a recurring template's schedule can't be read",
  scheduleTarget: "A recurring template's `into:` doesn't name one live page, so no note is made",
  searchCondition: "A condition of a search can't be read, so it finds nothing",
  searchOperator: "A search has no such operator, so it isn't read as one",
  requestUnknown: "The request has a field or a parameter the endpoint doesn't, so it is ignored",
  requestInvalid: "A field or a parameter of a refused request can't be read",
  blockFailed: "The block reads, but its search or formula can't be worked out",
} as const;

/** Where the API tells what is wrong with a request it answers all the same, as a JSON list. */
export const PROBLEMS_HEADER = "x-pad-problems";

export type ProblemCode = keyof typeof PROBLEMS;

export type Problem = {
  /** For a program to branch on. */
  readonly code: ProblemCode;
  /** The whole of it, for a person or an agent to read. */
  readonly message: string;
  /** The block's name, as written. */
  readonly component?: string;
  /** Where in the text, from 1: the line at fault, or the one its block starts on. */
  readonly line?: number;
  /** Where in a search, from 1, in characters. */
  readonly position?: number;
  /** The field, or a schedule's property; as a path when it is inside another: `highlight[0].tone`. */
  readonly field?: string;
  /** The component's place in its `pad-row`, from 1. */
  readonly item?: number;
  /** What would be accepted, when it is a known set. */
  readonly accepted?: readonly string[];
  /** The accepted one that is nearest to what was written. */
  readonly suggestion?: string;
};

/** `line 3, pad-view: …`, as a terminal shows one. */
export const problemText = ({ line, component, message, code, field }: Problem) =>
  [
    [line && `line ${line}`, component ?? (code.startsWith("schedule") && field)]
      .filter(Boolean)
      .join(", "),
    message,
  ]
    .filter(Boolean)
    .join(": ");
