// What code reads by property rather than by import: a program's globals, such as `Bun.YAML`, reach
// a file without an import to hold a rule against (test/architecture.test.ts).
import { parseSync } from "oxc-parser";

export type Node = { type: string; [key: string]: unknown };

export const isNode = (value: unknown): value is Node =>
  typeof value === "object" && value !== null && "type" in value;

/** A property's name, unless it is worked out as the code runs. */
export const keyOf = (key: Node, computed: unknown) => {
  const name = computed || key.type === "Literal" ? key["value"] : key["name"];
  return typeof name === "string" ? name : undefined;
};

/** What only wraps another expression: `(x)`, `x!`, `x as T`, `await x`, `a?.b`. */
const inside = (node: Node) =>
  isNode(node["expression"])
    ? node["expression"]
    : node.type === "AwaitExpression" && node["argument"];

/**
 * The properties `source` reads, each spelled out from its root (`process.env.HOME`), as far as its
 * names are written in the code. What comes from the `bun` package is `Bun`'s, however it is taken:
 * `import { YAML } from "bun"` and `const { YAML } = Bun` both read `Bun.YAML`.
 */
export function propertyReads(path: string, source: string): string[] {
  const { program, errors } = parseSync(path, source);
  if (errors.length) throw new Error(`${path}: ${errors[0]!.message}`);
  const found: string[] = [];
  const imported = new Map<string, string>();

  for (const node of program.body as unknown as Node[]) {
    if (node.type !== "ImportDeclaration" || node["importKind"] === "type") continue;
    if ((node["source"] as Node)["value"] !== "bun") continue;
    for (const taken of node["specifiers"] as Node[]) {
      if (taken["importKind"] === "type") continue;
      const name = isNode(taken["imported"]) ? keyOf(taken["imported"], false) : undefined;
      const read = name === undefined || name === "default" ? "Bun" : `Bun.${name}`;
      imported.set((taken["local"] as Node)["name"] as string, read);
      found.push(read);
    }
  }

  const spelled = (node: unknown): string | undefined => {
    if (!isNode(node)) return undefined;
    if (node.type === "Identifier") {
      const name = node["name"] as string;
      return imported.get(name) ?? name;
    }
    if (node.type === "ImportExpression")
      return (node["source"] as Node)["value"] === "bun" ? "Bun" : undefined;
    if (node.type !== "MemberExpression") return spelled(inside(node));
    const from = spelled(node["object"]);
    const name = keyOf(node["property"] as Node, node["computed"]);
    if (from === undefined || name === undefined) return from;
    return from === "globalThis" ? name : `${from}.${name}`;
  };

  const walk = (node: unknown): void => {
    if (Array.isArray(node)) return node.forEach(walk);
    if (!isNode(node)) return;
    if (node.type === "MemberExpression") {
      const read = spelled(node);
      if (read !== undefined) found.push(read);
    }
    const pattern = node.type === "VariableDeclarator" ? node["id"] : undefined;
    if (isNode(pattern) && pattern.type === "ObjectPattern") {
      const from = spelled(node["init"]);
      for (const taken of pattern["properties"] as Node[]) {
        const name = isNode(taken["key"]) ? keyOf(taken["key"], taken["computed"]) : undefined;
        if (from !== undefined && name !== undefined) found.push(`${from}.${name}`);
      }
    }
    Object.values(node).forEach(walk);
  };
  walk(program.body);
  return found;
}
