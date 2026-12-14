// Follows what the PWA reads from its dictionary, through the syntax tree: `t.section.key` from the
// `t` of src/web/lib/lang, or `dictionary.web.section.key`.
import { parseSync } from "oxc-parser";

type Node = { type: string; [key: string]: unknown };

/** The local names a file imports `t` and `dictionary` by: no other `t` is the dictionary. */
function imported(body: Node[]): Map<string, string> {
  const names = new Map<string, string>();
  for (const node of body) {
    if ((node["source"] as { value?: string } | undefined)?.value !== "@/web/lib/lang") continue;
    for (const s of (node["specifiers"] as Node[] | undefined) ?? [])
      names.set(
        (s["local"] as { name: string }).name,
        (s["imported"] as { name?: string } | undefined)?.name ?? "",
      );
  }
  return names;
}

const FUNCTION = /Function(Expression|Declaration)$/;

/** Whether `node` declares a `name` of its own, so reads of it inside aren't the dictionary's. */
const declares = (node: Node, name: string) =>
  FUNCTION.test(node.type) &&
  (node["params"] as { name?: string }[]).some((param) => param.name === name);

/** A member chain's root and the names read from it, up to the first that is worked out. */
function chain(node: Node): { root: string; names: string[] } | undefined {
  if (node.type === "Identifier") return { root: node["name"] as string, names: [] };
  if (node.type !== "MemberExpression") return undefined;
  const object = chain(node["object"] as Node);
  const property = node["property"] as { type: string; name?: string; value?: unknown };
  const name = node["computed"] ? property.value : property.name;
  if (!object) return undefined;
  return typeof name === "string"
    ? { root: object.root, names: [...object.names, name] }
    : // A worked-out key reads anything under what comes before it.
      { root: object.root, names: object.names };
}

/**
 * The paths `source` reads from the dictionary, each as far as it is spelled out: a path that stops
 * at a section (`t.status`, `t.views.layouts[key]`) reads all of it.
 */
export function reads(path: string, source: string): string[][] {
  const { program, errors } = parseSync(path, source);
  if (errors.length) throw new Error(`${path}: ${errors[0]!.message}`);
  const found: string[][] = [];
  const names = imported(program.body as unknown as Node[]);

  const walk = (node: unknown): void => {
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    if (!node || typeof node !== "object" || !("type" in node)) return;
    const n = node as Node;
    if (n.type === "ImportDeclaration" || [...names.keys()].some((name) => declares(n, name)))
      return;
    // Names that are spelled like a read and aren't one.
    if ((n.type === "Property" && !n["computed"]) || n.type === "JSXAttribute") {
      walk(n["value"]);
      return;
    }
    if (n.type.startsWith("TS") && !n["expression"]) return;
    const read = chain(n);
    const root = read && names.get(read.root);
    if (read && root === "t") found.push(read.names);
    else if (read && root === "dictionary" && read.names[0] === "web")
      found.push(read.names.slice(1));
    if (read) {
      // The chain is taken whole; a worked-out key may still read something itself.
      for (let at = n; at.type === "MemberExpression"; at = at["object"] as Node)
        if (at["computed"]) walk(at["property"]);
      return;
    }
    for (const child of Object.values(n)) if (child && typeof child === "object") walk(child);
  };
  walk(program);
  return found;
}

/** The dictionary's texts, by path, that none of `paths` reads. */
export function unread(dictionary: object, paths: string[][]): string[] {
  const used = new Set<string>();
  const texts: string[] = [];
  const list = (value: unknown, at: string) => {
    if (typeof value !== "object" || value === null || Array.isArray(value)) texts.push(at);
    else for (const [key, child] of Object.entries(value)) list(child, at ? `${at}.${key}` : key);
  };
  list(dictionary, "");
  for (const path of paths) {
    let value: unknown = dictionary;
    const at: string[] = [];
    for (const name of path) {
      if (typeof value !== "object" || value === null || !Object.hasOwn(value, name)) break;
      value = (value as Record<string, unknown>)[name];
      at.push(name);
    }
    used.add(at.join("."));
  }
  return texts.filter(
    (text) => ![...used].some((read) => !read || text === read || text.startsWith(`${read}.`)),
  );
}
