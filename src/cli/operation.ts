// Which command this run of `pad` is, for the server's log: read from the arguments, since Effect
// tells a command's handler its input and not its name.
import type * as Command from "effect/cli/Command";

/** Flags every command takes before or after its name, with a value of their own (cli/flags.ts). */
const WITH_VALUE = new Set(["--agent", "--model"]);

/**
 * The full name of the command `args` run, a subcommand after its group's, or undefined for none.
 * Only names from the tree come out, whatever the arguments hold.
 */
export const operationOf = (
  args: readonly string[],
  commands: readonly Command.Command.Any[],
): string | undefined => {
  const names: string[] = [];
  let level = commands;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!;
    if (arg === "--") break;
    if (WITH_VALUE.has(arg)) i++;
    if (arg.startsWith("-")) continue;
    const command = level.find((c) => c.name === arg || c.alias === arg);
    if (!command) break;
    names.push(command.name);
    level = command.subcommands.flatMap((group) => group.commands);
  }
  return names.length ? names.join(" ") : undefined;
};
