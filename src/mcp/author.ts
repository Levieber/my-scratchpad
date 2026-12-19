// Who an MCP write is attributed to: the name the agent's client gives itself, so `author:` tells
// agents apart without configuring each one. No table of known agents: a different label is
// PAD_AUTHOR's job.
import * as McpServer from "effect/ai/McpServer";
import * as Effect from "effect/Effect";

import { WritingAs } from "@/client/client";
import { normalizeAuthor } from "@/shared/author";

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
