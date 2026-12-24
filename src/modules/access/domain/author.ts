// Who a credential or an MCP client writes as, from the name it gives itself, and where it writes
// from: the scratchpad client it used (docs/clients.md), the program that drove that client and the
// model it ran.

const MAX_LENGTH = 40;

/**
 * `author:agent` already means anyone but the person, so a nameless client lands there. `human` is
 * the person's own name: a client calling itself that would hide its writes among theirs. `system` is
 * the server's (SERVER_AUTHOR, activity/domain/activity.ts), which is no agent whose changes are reviewed.
 */
const FALLBACK_AUTHOR = "agent";
const NOT_A_NAME = new Set(["unknown", "human", "system"]);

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

/** An author's name is never missing, nor the person's or the server's. */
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
  /**
   * The AI model that wrote, such as `claude-opus-5-5`, as it says itself: a program changes model
   * between two writes, so no credential can vouch for it and nothing is decided by it.
   */
  model: string | null;
};

/** Each part of an origin a search can ask for, and the filter that leaves it out. */
export const ORIGIN_FILTERS = {
  client: "notClients",
  caller: "notCallers",
  model: "notModels",
} as const;
export const ORIGIN_PARTS = ["client", "caller", "model"] as const satisfies (keyof Origin)[];

/** A search's filters by origin: one value of each part, and any number left out. */
export type OriginQuery = { [Part in keyof Origin]?: string | undefined } & {
  [Excluded in (typeof ORIGIN_FILTERS)[keyof Origin]]?: readonly string[] | undefined;
};

/** The same origin, however a server or an archive from before they were recorded leaves them out. */
export const originOf = ({ client, caller, model }: Partial<Origin>): Origin => ({
  client: client ?? null,
  caller: caller ?? null,
  model: model ?? null,
});

export const sameOrigin = (a: Origin, b: Origin) =>
  ORIGIN_PARTS.every((part) => a[part] === b[part]);

/** The names an origin is known by, client first. */
export const originNames = (origin: Partial<Origin>) =>
  ORIGIN_PARTS.flatMap((part) => origin[part] || []);

/** An origin in one line, `mcp · claude-code · claude-opus-5-5`; empty when nothing is known. */
export const originWords = (origin: Partial<Origin>) => originNames(origin).join(" · ");

/**
 * A model's id as it is recorded: lowercase, keeping the dots, slashes and colons ids have
 * (`openai/gpt-5.2`), at most 80 characters; null when that leaves nothing.
 */
export const normalizeModel = (id: string | undefined) =>
  (id ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9._:/-]+/g, "-")
    .replace(/^-+/, "")
    .slice(0, 80)
    .replace(/-+$/, "") || null;
