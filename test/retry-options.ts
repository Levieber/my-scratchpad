// Where a test asks to be run again until it passes (test/no-retries.test.ts).
import { isNode, keyOf, type Node } from "@test/property-reads";
import { parseSync } from "oxc-parser";

/** bun's own, and ours over them: `describeE2E`, `testIn`. */
const DECLARES = /^(test|it|describe)(?![a-z])/;

/** The name a call starts from: `test` in `test.skipIf(slow)("…")` and in `test.each([1])("…")`. */
const rootOf = (node: unknown): string | undefined => {
  if (!isNode(node)) return undefined;
  if (node.type === "Identifier") return node["name"] as string;
  return rootOf(node["object"] ?? node["callee"] ?? node["tag"] ?? node["expression"]);
};

const isOff = (value: unknown) =>
  isNode(value) && value.type === "Literal" && (value["value"] === false || value["value"] === 0);

/**
 * The tests and groups in `source` whose own options set a retry, as they are written there. Any
 * other `retry` is the code's: a query's, or one inside the test. Options are read where they are
 * written and through the file's own constants, not from another file.
 */
export function retriedTests(path: string, source: string): string[] {
  const { program, errors } = parseSync(path, source);
  if (errors.length) throw new Error(`${path}: ${errors[0]!.message}`);
  const calls: Node[] = [];
  const constants = new Map<string, unknown>();
  const renamed = new Set<string>();

  const walk = (node: unknown): void => {
    if (Array.isArray(node)) return node.forEach(walk);
    if (!isNode(node)) return;
    if (node.type === "CallExpression") calls.push(node);
    if (node.type === "VariableDeclarator" && isNode(node["id"]))
      constants.set(node["id"]["name"] as string, node["init"]);
    if (node.type === "ImportDeclaration" && (node["source"] as Node)["value"] === "bun:test")
      for (const { imported, local } of node["specifiers"] as Node[])
        if (isNode(imported) && DECLARES.test(keyOf(imported, false) ?? ""))
          renamed.add((local as Node)["name"] as string);
    Object.values(node).forEach(walk);
  };
  walk(program.body);

  const retries = (options: unknown, seen: readonly string[] = []): boolean => {
    if (!isNode(options)) return false;
    if (isNode(options["expression"])) return retries(options["expression"], seen);
    if (options.type === "Identifier") {
      const name = options["name"] as string;
      return !seen.includes(name) && retries(constants.get(name), [...seen, name]);
    }
    if (options.type !== "ObjectExpression") return false;
    return (options["properties"] as Node[]).some((property) =>
      property.type === "SpreadElement"
        ? retries(property["argument"], seen)
        : keyOf(property["key"] as Node, property["computed"]) === "retry" &&
          !isOff(property["value"]),
    );
  };

  return calls
    .filter(({ callee, arguments: given }) => {
      const root = rootOf(callee) ?? "";
      // After the name, before or after the body.
      return (
        (DECLARES.test(root) || renamed.has(root)) &&
        (given as unknown[]).slice(1).some((options) => retries(options))
      );
    })
    .map(({ start, end }) => source.slice(start as number, end as number));
}
