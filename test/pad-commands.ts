// Which `pad` commands and flags exist, for the tests that hold what is written about them to it.
import { AGENT_NAMES } from "@integrations/agents/setup/names";
import type * as Command from "effect/cli/Command";
import type * as HelpDoc from "effect/cli/HelpDoc";

import { commands } from "@/cli/commands/all";

export const subcommands = (command: Command.Command.Any) =>
  command.subcommands.flatMap((group) => group.commands);

const hasHelpDoc = (
  command: Command.Command.Any,
): command is Command.Command.Any & {
  readonly buildHelpDoc: (path: readonly string[]) => HelpDoc.HelpDoc;
} => "buildHelpDoc" in command && typeof command.buildHelpDoc === "function";

/** The flags a command takes of its own, by name: not those every command takes. */
export const flagsOf = (command: Command.Command.Any) =>
  hasHelpDoc(command) ? command.buildHelpDoc([]).flags.map((flag) => flag.name) : [];

/**
 * Whether `pad <words> [--flag ...]` is a real command: each word before flags is a name or alias
 * under the one before, and every `--flag` exists on that command.
 */
export function isPadCommand(line: string) {
  const [first, ...rest] = line.split(" ");
  if (first !== "pad") return false;
  const firstFlag = rest.findIndex((token) => token.startsWith("--"));
  const words = firstFlag === -1 ? rest : rest.slice(0, firstFlag);
  const flagTokens = firstFlag === -1 ? [] : rest.slice(firstFlag);
  if (words.length === 0 || flagTokens.some((t) => !t.startsWith("--"))) return false;
  const flags = flagTokens.map((f) => f.slice(2));
  let level: readonly Command.Command.Any[] = commands;
  let current: Command.Command.Any | undefined;
  for (const word of words) {
    current = level.find((c) => c.name === word || c.alias === word);
    if (!current) return false;
    level = subcommands(current);
  }
  if (!current) return false;
  if (flags.length === 0) return true;
  const knownFlags = new Set(flagsOf(current));
  return flags.every((flag) => knownFlags.has(flag));
}

/** What a line asks of `pad`, as `isPadCommand` takes it: without arguments, or the flags of every command. */
function commandIn(line: string) {
  // What comes after a pipe is another program's.
  const tokens = line
    .trim()
    .split(/\s+[|;&]/)[0]!
    .split(/\s+/);
  const end = tokens.findIndex((token) => !/^[a-z]+$/.test(token));
  const words = end === -1 ? tokens : tokens.slice(0, end);
  const flags = tokens.filter((token) => /^--[a-z-]+$/.test(token) && !EVERYWHERE.has(token));
  return words.length > 1 ? [[...words, ...flags].join(" ")] : [];
}

const EVERYWHERE = new Set(["--help", "--agent", "--json", "--model"]);

/** The commands a text names in backticks. */
export const padCommandsIn = (text: string) =>
  [...text.matchAll(/`(pad [^`]+)`/g)].flatMap(([, line]) => commandIn(line!));

/** The commands a script runs: at the start of a line, after a setting, a pipe or another command. */
export const padCommandsRun = (script: string) =>
  [
    ...script.matchAll(
      /(?:^|[|;&(])[ \t]*(?:[A-Z_]+=(?:"[^"]*"|\S*)[ \t]+)*(pad (?:[^|;&)#\n$]|\$(?!\())*)/gm,
    ),
  ].flatMap(([, line]) => commandIn(line!));

/** Those that aren't there. An agent's name is an argument, checked against the names there are. */
export const unknownPadCommands = (lines: readonly string[]) =>
  lines.filter((line) => {
    const [, command, , agent] = line.split(" ");
    if (command === "agent" && agent && !agent.startsWith("--"))
      return !(AGENT_NAMES as readonly string[]).includes(agent);
    return !isPadCommand(line);
  });
