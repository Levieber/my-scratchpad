// What Effect's CLI prints by itself (help headings, the built-in flags, parse errors), in
// another language than the English it writes. English is left to Effect.
import type * as CliError from "effect/cli/CliError";
import * as CliOutput from "effect/cli/CliOutput";
import type * as HelpDoc from "effect/cli/HelpDoc";
import * as Option from "effect/Option";

import type { Dictionary } from "@/shared/i18n";

// Effect's headings are each a line of their own (bold on a terminal).
// oxlint-disable-next-line no-control-regex
const HEADING = /^((?:\u001B\[1m)?)([A-Z][A-Z ]+?)((?:\u001B\[0m)?)$/gm;
// oxlint-disable-next-line no-control-regex
const OPTIONAL = /\(optional\)(?=(?:\u001B\[0m)?$)/gm;

const CHOICES = /\(choices: (?=[^()]*\))/g;

/** What a value had to be, from the words Effect's parsers use. */
const expectation = (t: Dictionary, expected: string) =>
  t.cli.chrome.expected(
    expected
      .replace(/^Expected:? /, "")
      .replace("a string representing a finite number", t.cli.chrome.aNumber),
  );

// The sentences Effect raises as what was expected, for a flag given twice or a --no- flag given a
// value.
const ONCE = "at most 1 value";
const OMIT_VALUE = /^omit the value and use (.+) by itself to set --(\S+) to false$/;

const errorLine = (t: Dictionary, error: CliError.CliError): string => {
  const words = t.cli.chrome;
  const suggestions = (names: readonly string[]) =>
    names.length ? `\n\n  ${words.didYouMean}\n    ${names.join("\n    ")}` : "";
  switch (error._tag) {
    case "UnrecognizedOption":
      return (
        words.unrecognizedFlag(error.option) +
        (error.command ? words.inCommand(error.command.join(" ")) : "") +
        suggestions(error.suggestions)
      );
    case "DuplicateOption":
      return words.duplicateFlag(error.option, error.parentCommand, error.childCommand);
    case "MissingOption":
      return words.missingFlag(error.option);
    case "MissingArgument":
      return words.missingArgument(error.argument);
    case "UnexpectedArgument":
      return words.unexpectedArguments(error.arguments.map((a) => JSON.stringify(a)).join(", "));
    case "InvalidValue": {
      if (error.expected === ONCE) return words.givenOnce(error.option);
      const omit = OMIT_VALUE.exec(error.expected);
      if (omit) return words.omitValue(omit[1]!, omit[2]!);
      const expected = expectation(t, error.expected);
      if (error.kind === "argument")
        return `${words.invalidArgument(error.option, error.value)} ${expected}`;
      return error.value
        ? `${words.invalidFlag(error.option, error.value)} ${expected}`
        : `${words.missingValue(error.option)} ${expected}`;
    }
    case "UnknownSubcommand":
      return (
        words.unknownSubcommand(error.subcommand) +
        (error.parent ? words.ofCommand(error.parent.join(" ")) : "") +
        suggestions(error.suggestions)
      );
    // Their words are whoever raised them's.
    case "ShowHelp":
    case "UserError":
    case "ValidationError":
      break;
  }
  return error.message;
};

export const formatter = (t: Dictionary): CliOutput.Formatter => {
  const base = CliOutput.defaultFormatter();
  const words = t.cli.chrome;
  const globals: Record<string, string> = words.globals;

  // Laid out by Effect's formatter, which keeps a terminal's colour and escapes the control
  // characters of what was typed.
  const worded = (error: CliError.CliError) =>
    ({ _tag: error._tag, message: errorLine(t, error) }) as CliError.CliError;
  const formatErrors = (errors: readonly CliError.CliError[]) =>
    base
      .formatErrors(errors.map(worded))
      .replace(/ERRORS?/, errors.length === 1 ? words.error : words.errors);

  return {
    formatVersion: base.formatVersion,
    formatHelpDoc: (doc: HelpDoc.HelpDoc) =>
      base
        .formatHelpDoc({
          ...doc,
          ...(doc.globalFlags && {
            globalFlags: doc.globalFlags.map((flag) => ({
              ...flag,
              description: Object.hasOwn(globals, flag.name)
                ? Option.some(globals[flag.name]!)
                : flag.description,
            })),
          }),
        })
        .replace(HEADING, (line, open: string, heading: string, close: string) =>
          Object.hasOwn(words.headings, heading)
            ? `${open}${words.headings[heading]}${close}`
            : line,
        )
        .replace(OPTIONAL, words.optional)
        .replace(CHOICES, `(${words.choices}: `),
    formatCliError: (error) => base.formatCliError(worded(error)),
    formatError: (error) => formatErrors([error]),
    formatErrors,
  };
};
