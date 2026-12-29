// Where code words a date and leaves its time zone to the device (test/architecture.test.ts).
import { isNode, keyOf, type Node } from "@test/property-reads";
import { parseSync } from "oxc-parser";

const WORDS = /^toLocale(Date|Time)?String$/;
// These read the device's zone, and take no other.
const READS = /^(get(Date|Day|Month|FullYear|Hours|Minutes)|to(Date|Time)String)$/;

/**
 * Each place in `source` that words a date, or reads a part of one, without naming a time zone, as
 * it is written there. A number's `toLocaleString` is told as well: no syntax sets it apart.
 */
export function zonelessDates(path: string, source: string): string[] {
  const { program, errors } = parseSync(path, source);
  if (errors.length) throw new Error(`${path}: ${errors[0]!.message}`);
  const found: string[] = [];
  const constants: { name: string; value: unknown; end: number }[] = [];

  const walk = (node: unknown, visit: (node: Node) => void): void => {
    if (Array.isArray(node)) return node.forEach((each) => walk(each, visit));
    if (!isNode(node)) return;
    visit(node);
    Object.values(node).forEach((each) => walk(each, visit));
  };

  /** Whether these options name a zone, themselves or in a constant of the file that they take. */
  const namesZone = (options: unknown): boolean => {
    if (!isNode(options)) return false;
    if (isNode(options["expression"])) return namesZone(options["expression"]);
    if (options.type === "Identifier") {
      // The last one written before it, as functions of a file use the same names.
      const before = (c: { name: string; end: number }) =>
        c.name === options["name"] && c.end <= (options["start"] as number);
      return namesZone(constants.findLast(before)?.value);
    }
    if (options.type !== "ObjectExpression") return false;
    return (options["properties"] as Node[]).some((property) =>
      property.type === "SpreadElement"
        ? namesZone(property["argument"])
        : keyOf(property["key"] as Node, property["computed"]) === "timeZone",
    );
  };

  walk(program.body, (node) => {
    const name = node.type === "VariableDeclarator" && (node["id"] as Node)["name"];
    if (typeof name === "string")
      constants.push({ name, value: node["init"], end: node["end"] as number });
  });
  walk(program.body, (node) => {
    if (node.type !== "CallExpression" && node.type !== "NewExpression") return;
    const callee = node["callee"] as Node;
    if (callee.type !== "MemberExpression") return;
    const name = keyOf(callee["property"] as Node, callee["computed"]) ?? "";
    const words = WORDS.test(name) || name === "DateTimeFormat";
    if (READS.test(name) || (words && !namesZone((node["arguments"] as unknown[])[1])))
      found.push(source.slice(node["start"] as number, node["end"] as number));
  });
  return found;
}
