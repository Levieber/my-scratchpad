import { expect, test } from "bun:test";

import { commands } from "@/cli/commands/all";
import { operationOf } from "@/cli/operation";

test.each([
  ["ls", "ls"],
  ["ls my private search", "ls"],
  ["add ls", "add"],
  ["trash restore n1", "trash restore"],
  ["views --json add Name", "views add"],
  // The names help lists second are the same commands.
  ["list", "ls"],
  ["views delete Name", "views rm"],
  // Shared flags go anywhere, and their values are no command.
  ["--agent ls add text", "add"],
  ["--agent=ls --json --model rm show n1", "show"],
  ["ls -- rm", "ls"],
])("`pad %s` is logged as %s", (line, operation) => {
  expect(operationOf(line.split(" "), commands)).toBe(operation);
});

test.each(["", "--help", "my-private-typo ls", "-- ls"])("`pad %s` names no command", (line) => {
  expect(operationOf(line.split(" ").filter(Boolean), commands)).toBeUndefined();
});
