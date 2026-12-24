// Which declarations of the repository's modules a set of files reaches, and those modules cut down
// to them. A module is shared for a function or a type, and brings everything else in it along: this
// is what lets a copy of the code (scripts/raycast-store.ts) hold only what it uses.
//
// It works on top-level statements, by name: a statement kept keeps whatever top-level name it
// mentions. A local variable that shadows one keeps too much, never too little.
import { parseSync } from "oxc-parser";

/** Where an import points: a repository file, or undefined for a package. */
type Resolve = (specifier: string, from: string) => string | undefined;

type Node = { type: string; start: number; end: number; [key: string]: unknown };
type Import = { local: string; imported: string; from: string; text: string };
type Statement = {
  /** Its source, with the comments above it. */
  text: string;
  comments: string;
  declares: string[];
  mentions: Set<string>;
  /** For an import: what it takes, and whether all of it as types. */
  imports?: Import[];
  typeOnly?: boolean;
  from?: string;
  /** `export … from`: only an entry has one, and what it names is taken whole. */
  passesOn?: boolean;
};

const isNode = (value: unknown): value is Node =>
  typeof value === "object" && value !== null && "type" in value;

/** The names a node mentions, without those that only name a property of something. */
function mentionsOf(node: Node, into = new Set<string>()) {
  if ((node.type === "Identifier" || node.type === "JSXIdentifier") && "name" in node)
    into.add(node["name"] as string);
  for (const [key, value] of Object.entries(node)) {
    const names = key === "property" || key === "key";
    if (names && node["computed"] === false && node["shorthand"] !== true) continue;
    if (key === "right" && node.type === "TSQualifiedName") continue;
    for (const child of Array.isArray(value) ? value : [value])
      if (isNode(child)) mentionsOf(child, into);
  }
  return into;
}

function declaredBy(node: Node): string[] {
  if (node.type === "VariableDeclaration")
    // Without its type, which names others; a pattern declares every name in it.
    return (node["declarations"] as Node[]).flatMap((d) => [
      ...mentionsOf({ ...(d["id"] as Node), typeAnnotation: null }),
    ]);
  return isNode(node["id"]) ? [node["id"]["name"] as string] : [];
}

function statementsOf(file: string, source: string): Statement[] {
  const { program, errors } = parseSync(file, source);
  if (errors.length > 0) throw new Error(`${file}: ${errors[0]!.message}`);
  let end = 0;
  return (program.body as unknown as Node[]).map((node) => {
    const comments = source.slice(end, node.start).trim();
    end = node.end;
    const statement = { comments, text: source.slice(node.start, node.end) };
    if (node.type === "ImportDeclaration") {
      const from = (node["source"] as Node)["value"] as string;
      const imports = (node["specifiers"] as Node[]).map((s): Import => {
        const imported = s["imported"] as Node | undefined;
        return {
          local: (s["local"] as Node)["name"] as string,
          imported:
            s.type === "ImportNamespaceSpecifier"
              ? "*"
              : ((imported?.["name"] as string | undefined) ?? "default"),
          from,
          text: source.slice(s.start, s.end),
        };
      });
      const typeOnly = node["importKind"] === "type";
      return { ...statement, declares: [], mentions: new Set(), imports, typeOnly, from };
    }
    if (isNode(node["source"])) {
      const from = node["source"]["value"] as string;
      return { ...statement, declares: [], mentions: new Set(), passesOn: true, from };
    }
    const declaration = isNode(node["declaration"]) ? node["declaration"] : node;
    return { ...statement, declares: declaredBy(declaration), mentions: mentionsOf(node) };
  });
}

/**
 * The modules `entries` reach, by file: the entries whole, the others with only the statements
 * reached, and every import with only the names still used. `packages` are the packages imported.
 */
export function reach(
  entries: readonly string[],
  read: (file: string) => string,
  resolve: Resolve,
): { modules: Map<string, string>; packages: Set<string> } {
  const parsed = new Map<string, Statement[]>();
  const kept = new Map<string, Set<Statement>>();
  const statements = (file: string) => {
    if (!parsed.has(file)) {
      parsed.set(file, statementsOf(file, read(file)));
      kept.set(file, new Set());
    }
    return parsed.get(file)!;
  };

  const keep = (file: string, statement: Statement) => {
    if (kept.get(file)!.has(statement)) return;
    kept.get(file)!.add(statement);
    for (const name of statement.mentions) need(file, name);
  };
  /** Keeps what declares `name` in `file`, or follows it to where it is imported from. */
  const need = (file: string, name: string) => {
    for (const statement of statements(file)) {
      if (statement.declares.includes(name) || name === "*") keep(file, statement);
      for (const taken of statement.imports ?? []) {
        if (taken.local !== name) continue;
        const target = resolve(taken.from, file);
        if (target) enter(target, taken.imported);
      }
    }
  };
  /** A module reached: what it runs when loaded comes with it. */
  const enter = (file: string, name: string) => {
    if (!entries.includes(file) && statements(file).some((s) => s.passesOn))
      throw new Error(`${file} exports from another module: import from that one instead`);
    for (const s of statements(file))
      if (!s.imports && !s.passesOn && s.declares.length === 0) keep(file, s);
    need(file, name);
  };
  for (const file of entries) {
    enter(file, "*");
    for (const { imports, from, passesOn } of statements(file))
      if (passesOn || imports?.length === 0) {
        const target = resolve(from!, file);
        if (target) enter(target, "*");
      }
  }

  const modules = new Map<string, string>();
  const packages = new Set<string>();
  for (const [file, all] of parsed) {
    const held = kept.get(file)!;
    const used = new Set([...held].flatMap((s) => [...s.mentions]));
    const whole = entries.includes(file);
    const parts = all.flatMap((statement) => {
      const { imports, comments, from } = statement;
      if (!imports)
        return held.has(statement) ? [[comments, statement.text].filter(Boolean).join("\n")] : [];
      const taken = imports.filter((i) => whole || used.has(i.local));
      // The comment above an import is the module's own: it says what the file is.
      if (taken.length === 0 && imports.length > 0) return comments ? [comments] : [];
      if (!resolve(from!, file)) packages.add(from!);
      const text =
        taken.length === imports.length
          ? statement.text
          : `import ${statement.typeOnly ? "type " : ""}{ ${taken.map((i) => i.text).join(", ")} } from "${from}";`;
      return [[comments, text].filter(Boolean).join("\n")];
    });
    modules.set(file, whole ? read(file) : `${parts.join("\n\n")}\n`);
  }
  return { modules, packages };
}
