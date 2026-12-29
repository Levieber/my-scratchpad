// Where code words a date and leaves its time zone to the device (test/architecture.test.ts).
import { isNode, keyOf, type Node } from "@test/property-reads";
import { parseSync } from "oxc-parser";

const WORDS = /^toLocale(Date|Time)?String$/;
// These read the device's zone, and take no other.
const READS = /^(get(Date|Day|Month|FullYear|Hours|Minutes)|to(Date|Time)String)$/;

// What has names of its own.
const SCOPE = /Function|^(BlockStatement|StaticBlock|CatchClause|SwitchStatement|For.*Statement)$/;

/** The names a scope declares, each with its value when it is a constant's: any other may change. */
type Scope = { names: Map<string, Constant | undefined>; parent: Scope | undefined };
type Constant = { value: unknown; end: number; scope: Scope };

/** The names that a parameter or the left of a declaration gives: `{ a, b: [c] = [], ...d }`. */
const namesIn = (pattern: unknown): string[] => {
  if (Array.isArray(pattern)) return pattern.flatMap(namesIn);
  if (!isNode(pattern)) return [];
  if (pattern.type === "Identifier") return [pattern["name"] as string];
  const { properties, elements, value, left, argument, parameter } = pattern;
  return namesIn(properties ?? elements ?? value ?? left ?? argument ?? parameter);
};

/**
 * Each place in `source` that words a date, or reads a part of one, without naming a time zone, as
 * it is written there. A number's `toLocaleString` is told as well: no syntax sets it apart.
 */
export function zonelessDates(path: string, source: string): string[] {
  const { program, errors } = parseSync(path, source);
  if (errors.length) throw new Error(`${path}: ${errors[0]!.message}`);
  const calls: { call: Node; scope: Scope }[] = [];

  const declare = ({ declarations, kind }: Node, scope: Scope) => {
    for (const { id, init, end } of declarations as Node[]) {
      for (const name of namesIn(id)) scope.names.set(name, undefined);
      if (kind === "const" && isNode(id) && id.type === "Identifier")
        scope.names.set(id["name"] as string, { value: init, end: end as number, scope });
    }
  };

  const walk = (node: unknown, outer: Scope): void => {
    if (Array.isArray(node)) return node.forEach((each) => walk(each, outer));
    if (!isNode(node)) return;
    if (node.type === "VariableDeclaration") declare(node, outer);
    let scope = outer;
    if (SCOPE.test(node.type)) {
      scope = { names: new Map(), parent: outer };
      for (const name of namesIn(node["params"] ?? node["param"])) scope.names.set(name, undefined);
    }
    if (node.type === "CallExpression" || node.type === "NewExpression")
      calls.push({ call: node, scope });
    Object.values(node).forEach((each) => walk(each, scope));
  };

  /** Whether these options name a zone, themselves or in a constant of the file that they take. */
  const namesZone = (options: unknown, scope: Scope): boolean => {
    if (!isNode(options)) return false;
    if (isNode(options["expression"])) return namesZone(options["expression"], scope);
    if (options.type === "Identifier") {
      const name = options["name"] as string;
      let from: Scope | undefined = scope;
      while (from && !from.names.has(name)) from = from.parent;
      const constant = from?.names.get(name);
      // Written before it, so a constant that takes itself ends the search.
      return constant !== undefined && constant.end <= (options["start"] as number)
        ? namesZone(constant.value, constant.scope)
        : false;
    }
    if (options.type !== "ObjectExpression") return false;
    return (options["properties"] as Node[]).some((property) =>
      property.type === "SpreadElement"
        ? namesZone(property["argument"], scope)
        : keyOf(property["key"] as Node, property["computed"]) === "timeZone",
    );
  };

  // Read once every name is known, as a scope's names hold from its start.
  walk(program.body, { names: new Map(), parent: undefined });
  return calls.flatMap(({ call, scope }) => {
    const callee = call["callee"] as Node;
    if (callee.type !== "MemberExpression") return [];
    const name = keyOf(callee["property"] as Node, callee["computed"]) ?? "";
    const words = WORDS.test(name) || name === "DateTimeFormat";
    return READS.test(name) || (words && !namesZone((call["arguments"] as unknown[])[1], scope))
      ? [source.slice(call["start"] as number, call["end"] as number)]
      : [];
  });
}
