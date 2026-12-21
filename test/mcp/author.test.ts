import { describe, expect, test } from "bun:test";

import type * as McpServer from "effect/ai/McpServer";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";

import { WritingAs, WritingModel } from "@/client/client";
import type { Profile } from "@/config/client";
import { authorMiddleware, modelMiddleware } from "@/mcp/author";

type MiddlewareFn = (
  effect: Effect.Effect<unknown, unknown, unknown>,
  options: McpServer.MiddlewareOptions,
) => Effect.Effect<unknown, unknown, unknown>;

const fakeRequest = (payload?: unknown) => ({ payload }) as unknown as McpServer.MiddlewareOptions;

/** Builds a middleware layer and runs the single function it registers against `effect`. */
const applyMiddleware = <A, R>(
  layer: Layer.Layer<never>,
  effect: Effect.Effect<A, never, R>,
  request: McpServer.MiddlewareOptions,
) =>
  Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const ctx = yield* Layer.build(layer);
        const [, stack] = [...(ctx.mapUnsafe as Map<string, MiddlewareFn[]>).entries()].find(
          ([key]) => key.includes("Middleware"),
        )!;
        return (yield* stack[0]!(effect, request)) as A;
      }),
    ) as Effect.Effect<A>,
  );

describe("mcp authorMiddleware", () => {
  test("prefers an explicit sign-in profile over PAD_AUTHOR and client name", async () => {
    const profile: Profile = {
      name: "codex",
      author: "codex",
      caller: "codex-cli",
      missing: false,
    };
    const result = await applyMiddleware(
      authorMiddleware(profile, "ignored", () => "Claude Code"),
      WritingAs,
      fakeRequest(),
    );
    expect(result).toEqual(profile);
  });

  test("uses trimmed PAD_AUTHOR with normalized client caller when set", async () => {
    const result = await applyMiddleware(
      authorMiddleware(undefined, "  my-agent  ", () => "Claude Code"),
      WritingAs,
      fakeRequest(),
    );
    expect(result).toEqual({ author: "my-agent", caller: "claude-code" });
  });

  test("ignores blank PAD_AUTHOR and falls back to the calling client name", async () => {
    const result = await applyMiddleware(
      authorMiddleware(undefined, "   ", () => "OpenCode"),
      WritingAs,
      fakeRequest(),
    );
    expect(result).toEqual({ author: "opencode", caller: "opencode" });
  });
});

describe("mcp modelMiddleware", () => {
  test("provides WritingModel when arguments.model is a string", async () => {
    const result = await applyMiddleware(
      modelMiddleware,
      Effect.serviceOption(WritingModel),
      fakeRequest({ arguments: { model: "claude-sonnet-4" } }),
    );
    expect(Option.getOrUndefined(result)).toBe("claude-sonnet-4");
  });

  test("leaves WritingModel unset when payload or model is missing or non-string", async () => {
    for (const payload of [undefined, {}, { arguments: {} }, { arguments: { model: 42 } }]) {
      const result = await applyMiddleware(
        modelMiddleware,
        Effect.serviceOption(WritingModel),
        fakeRequest(payload),
      );
      expect(Option.getOrUndefined(result)).toBeUndefined();
    }
  });
});
