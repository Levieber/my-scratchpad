// YAML, and the `---` fields at the top of a markdown file. In `server/` because the parser is Bun's,
// which a browser doesn't have.

/** A YAML document; throws when it can't be read. */
export const parseYaml = (text: string): unknown => Bun.YAML.parse(text);

const FRONTMATTER = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/;
/** `key: some words # more`: YAML takes ` #` for a comment and drops the rest without a word. */
const CUT = /^([\w-]+):\s+(?!["'])\S.*\s#/m;

/**
 * A markdown file's fields, and its text after them. Every value has to be text as it was written,
 * so what YAML would read as something else (`060e48` is a number) is refused until it has quotes.
 */
export function readFrontmatter(source: string): { fields: Record<string, string>; body: string } {
  const [, head, body = ""] = FRONTMATTER.exec(source.replaceAll("\r\n", "\n")) ?? [];
  const read = head === undefined ? undefined : parseYaml(head);
  if (head === undefined || typeof read !== "object" || read === null || Array.isArray(read))
    throw new Error("It has no fields between two `---` lines at its top");
  const cut = CUT.exec(head)?.[1];
  if (cut) throw new Error(`"${cut}" is cut at its #: put the value in quotes`);
  const fields: Record<string, string> = {};
  for (const [name, value] of Object.entries(read)) {
    if (value !== null && typeof value !== "string")
      throw new Error(`"${name}" isn't text: put the value in quotes`);
    fields[name] = value ?? "";
  }
  return { fields, body };
}
