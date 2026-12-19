// Who a credential or an MCP client writes as, from the name it gives itself, and where it writes
// from: the scratchpad client it used (docs/clients.md) and the program that drove that client.

const MAX_LENGTH = 40;

/**
 * `author:agent` already means anyone but the person, so a nameless client lands there. `human` is
 * the person's own name: a client calling itself that would hide its writes among theirs.
 */
const FALLBACK_AUTHOR = "agent";
const NOT_A_NAME = new Set(["unknown", "human"]);

/**
 * Lowercase, each run outside `a-z0-9` one dash, trimmed of dashes, at most 40 characters; null
 * when that leaves nothing.
 */
export const normalizeName = (name: string | undefined) =>
  (name ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-/, "")
    .slice(0, MAX_LENGTH)
    .replace(/-$/, "") || null;

/** An author's name is never missing, nor the person's. */
export const normalizeAuthor = (name: string | undefined) => {
  const slug = normalizeName(name);
  return slug === null || NOT_A_NAME.has(slug) ? FALLBACK_AUTHOR : slug;
};

/**
 * The names an author wrote under before it had one name whatever it was used through: stored
 * writes keep the name they were made with, and a search for the author finds them all.
 */
const EARLIER_NAMES = new Map<string, readonly string[]>([
  ["claude", ["claude-code", "claude-ai"]],
]);

/** Every stored name, lowercase, that a search for `author` finds. */
export const authorNames = (author: string): readonly string[] => {
  const name = author.toLowerCase();
  return [name, ...(EARLIER_NAMES.get(name) ?? [])];
};

/** Where a write came from. Null: not said, or written before it was recorded. */
export type Origin = {
  /** The scratchpad client that called the API: `pwa`, `pad`, `mcp`, or a connected app's name. */
  client: string | null;
  /** The program that drove that client, such as `claude-code`; null for the person. */
  caller: string | null;
};

/** The same origin, however a server or an archive from before they were recorded leaves them out. */
export const originOf = ({ client, caller }: Partial<Origin>): Origin => ({
  client: client ?? null,
  caller: caller ?? null,
});

/** An origin in one line, `mcp · claude-code`; empty when nothing is known. */
export const originWords = ({ client, caller }: Partial<Origin>) =>
  [client, caller].filter(Boolean).join(" · ");
