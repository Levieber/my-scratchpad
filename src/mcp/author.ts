// Who an MCP write is attributed to: the agent whose sign-in the server uses, else the name the
// agent's client gives itself, so `author:` tells agents apart without configuring each one. No
// table of known agents: a different label is PAD_AUTHOR's job.
import * as McpServer from "effect/ai/McpServer";
import * as Effect from "effect/Effect";

import { WritingAs, WritingModel } from "@/client/client";
import type { Profile } from "@/config/client";
import { normalizeAuthor, normalizeName } from "@/modules/access/domain/author";
import { isObject } from "@/modules/views/domain/layouts";

/**
 * Sets who every tool call writes as: the `profile` of the sign-in, else PAD_AUTHOR (`fixed`) when
 * the server sets it, else the calling client's name, normalized; that name is the caller too.
 */
export const authorMiddleware = (
  profile: Profile | undefined,
  fixed: string | undefined,
  clientName: (request: McpServer.MiddlewareOptions) => string | undefined,
) => {
  // A blank PAD_AUTHOR would reach the API as no author, which it records as the person.
  const set = fixed?.trim();
  return McpServer.middleware((effect, request) => {
    const name = clientName(request);
    return Effect.provideService(
      effect,
      WritingAs,
      profile ?? { author: set || normalizeAuthor(name), caller: normalizeName(name) },
    );
  }).layer;
};

/**
 * The model each tool call says is writing, its `model` argument: an agent changes model while the
 * server runs, so no setting could tell. On a tool that only reads, it is a filter and writes nothing.
 */
export const modelMiddleware = McpServer.middleware((effect, { payload }) => {
  const args = isObject(payload) ? payload["arguments"] : undefined;
  const model = isObject(args) ? args["model"] : undefined;
  return typeof model === "string" ? Effect.provideService(effect, WritingModel, model) : effect;
}).layer;
