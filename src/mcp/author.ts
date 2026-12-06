// Who an MCP write is attributed to: the name the agent's client gives itself, so `author:` tells
// agents apart without configuring each one. No table of known agents: a different label is
// PAD_AUTHOR's job.
import * as McpServer from "effect/ai/McpServer";
import * as Effect from "effect/Effect";

import { WritingAs } from "@/client/client";

const MAX_LENGTH = 40;

/**
 * `author:agent` already means anyone but the person, so a nameless client lands there. `human` is
 * the person's own name: a client calling itself that would hide its writes among theirs.
 */
const FALLBACK = "agent";
const NOT_A_NAME = new Set(["unknown", "human"]);

/** Lowercase, each run outside `a-z0-9` one dash, trimmed of dashes, at most 40 characters. */
export const normalizeAuthor = (name: string | undefined) => {
  const slug = (name ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-/, "")
    .slice(0, MAX_LENGTH)
    .replace(/-$/, "");
  return slug === "" || NOT_A_NAME.has(slug) ? FALLBACK : slug;
};

/**
 * Sets the author of every tool call's writes: PAD_AUTHOR (`fixed`) when the server sets it, else
 * the calling client's name, normalized. Each transport knows its client differently.
 */
export const authorMiddleware = (
  fixed: string | undefined,
  clientName: (request: McpServer.MiddlewareOptions) => string | undefined,
) => {
  // A blank PAD_AUTHOR would reach the API as no author, which it records as the person.
  const set = fixed?.trim();
  return McpServer.middleware((effect, request) =>
    Effect.provideService(effect, WritingAs, set || normalizeAuthor(clientName(request))),
  ).layer;
};
