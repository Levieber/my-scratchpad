// Who a credential or an MCP client writes as, from the name it gives itself.

const MAX_LENGTH = 40;

/**
 * `author:agent` already means anyone but the person, so a nameless client lands there. `human` is
 * the person's own name: a client calling itself that would hide its writes among theirs.
 */
const FALLBACK_AUTHOR = "agent";
const NOT_A_NAME = new Set(["unknown", "human"]);

/** Lowercase, each run outside `a-z0-9` one dash, trimmed of dashes, at most 40 characters. */
export const normalizeAuthor = (name: string | undefined) => {
  const slug = (name ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-/, "")
    .slice(0, MAX_LENGTH)
    .replace(/-$/, "");
  return slug === "" || NOT_A_NAME.has(slug) ? FALLBACK_AUTHOR : slug;
};
