// What the server's log can say of a tool call: its name goes with each request it makes to the API
// and, on the remote server, how it went is a line of its own. Never its arguments or its answer,
// which hold what the person wrote.
import { CallToolResult } from "effect/ai/McpSchema";
import * as McpServer from "effect/ai/McpServer";
import * as Tool from "effect/ai/Tool";
import * as Cause from "effect/Cause";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Layer from "effect/Layer";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";
import * as SchemaIssue from "effect/SchemaIssue";

import { ApiError, Operation, RequestId } from "@/client/client";
import { isObject } from "@/modules/views/domain/layouts";
import { clip } from "@/shared/domain/closest";
import { REQUEST_ID_HEADER } from "@/shared/domain/operations";
import type { Problem } from "@/shared/domain/problems";
import { unknownInside, unknownNames } from "@/shared/domain/unknown-names";

import { Notes } from "./tools";

/** Where a tool's handler leaves why it failed: the middleware around it can't read its answer. */
type Outcome = { code?: string; error?: ApiError };
const Outcome = Context.Reference<Outcome | undefined>("pad/Mcp/Outcome", {
  defaultValue: () => undefined,
});

/** An error's code or, without one of the API's, whether it never answered or the tool refused. */
const codeOf = (error: ApiError) => error.code ?? (error.status === 0 ? "unreachable" : "refused");

/**
 * `handlers`, each noting why it failed and telling the agent the request's id: all it shows of a
 * failure is its message (`telling` adds the rest).
 */
export const reporting = <H extends object>(handlers: H): H =>
  Object.fromEntries(
    Object.entries(handlers).map(([name, handle]) => [
      name,
      (...args: unknown[]) =>
        (handle(...args) as Effect.Effect<unknown, ApiError>).pipe(
          Effect.tapCause((cause) =>
            Effect.map(Outcome, (outcome) => {
              if (!outcome) return;
              const error = Cause.squash(cause);
              outcome.code = error instanceof ApiError ? codeOf(error) : "internal";
              if (error instanceof ApiError) outcome.error = error;
            }),
          ),
          Effect.mapError(
            (e) =>
              new ApiError({
                status: e.status,
                message: e.told,
                code: e.code,
              }),
          ),
        ),
    ]),
  ) as H;

/**
 * `handlers`, without the `model` of a tool that changes something: it goes in a header (author.ts),
 * and the API says of one in a body that it is ignored. A tool that reads has it as a filter.
 */
export const modelApart = <H extends object>(handlers: H): H =>
  Object.fromEntries(
    Object.entries(handlers).map(([name, handle]) => [
      name,
      Context.get(Notes.tools[name as keyof typeof Notes.tools].annotations, Tool.Readonly)
        ? handle
        : ({ model: _model, ...args }: Record<string, unknown>, ...rest: unknown[]) =>
            handle(args, ...rest),
    ]),
  ) as H;

/** The API's messages that name what a tool doesn't take, or not what it was given, in its words. */
const inWords = (tool: string, args: Record<string, unknown>, error: ApiError) => {
  const id = args["id"] ?? args["note"];
  if (error.code === "noteChanged")
    return "The note changed since the version in `if_match`. Read it again with scratchpad_get, make your change on what it says now, and pass its new `updated_at` as `if_match` (scratchpad_diff with your old version as `since` shows what changed).";
  if (error.code === "noteNotFound" && typeof id === "string")
    return tool === "scratchpad_restore"
      ? `No note in the trash has the id "${id}" (scratchpad_trash lists them).`
      : `No note has the id "${id}" (scratchpad_search finds one by its words, and scratchpad_trash lists the deleted ones).`;
  if (error.code === "noteNotFound" && typeof args["link"] === "string")
    return `No note has the id or title "${clip(args["link"])}" (scratchpad_search finds one by its words, and scratchpad_trash lists the deleted ones).`;
  if (error.code === "componentNotFound")
    return `No component is named "${clip(String(args["name"]))}" (scratchpad_components without \`name\` lists them).`;
  if (error.code === "docsPageNotFound")
    return `No documentation page is named "${clip(String(args["page"]))}" (scratchpad_docs without \`page\` lists them, and with \`query\` finds them by their words).`;
  if (error.code === "sectionNotFound")
    return error.details?.rule === "sectionRepeated"
      ? "More than one section has this heading. Call scratchpad_get with only the `id` or `link`: a long note answers `sections`, with a name for each, and a short one its whole text."
      : "No section has this name. Call scratchpad_get with only the `id` or `link`: a long note answers `sections`, with their names, and a short one its whole text.";
  return error.message;
};

/** `handlers`, whose failures say what to do next with the tools and arguments an agent has. */
export const worded = <H extends object>(handlers: H): H =>
  Object.fromEntries(
    Object.entries(handlers).map(([name, handle]) => [
      name,
      (args: Record<string, unknown>, ...rest: unknown[]) =>
        Effect.mapError(
          handle(args, ...rest) as Effect.Effect<unknown, ApiError>,
          (e) =>
            new ApiError({
              status: e.status,
              code: e.code,
              requestId: e.requestId,
              details: e.details,
              message: inWords(name, args ?? {}, e),
            }),
        ),
    ]),
  ) as H;

const INVALID = "invalidArguments";

const wordIssues = SchemaIssue.makeFormatterStandardSchemaV1();

/** `edits[0].old`, as a problem names a field inside another. */
const pathOf = (path: readonly PropertyKey[]) =>
  path
    .map((key, i) => (typeof key === "number" ? `[${key}]` : `${i ? "." : ""}${String(key)}`))
    .join("");

/** Every argument that doesn't fit the tool, each in the shape the API tells a field's in. */
const unfit = (tool: Tool.Any, args: unknown): Problem[] => {
  const read = Schema.decodeUnknownResult(tool.parametersSchema as Schema.Codec<unknown>, {
    errors: "all",
  })(args);
  if (Result.isSuccess(read)) return [];
  return wordIssues(read.failure.issue).issues.map(({ path = [], message }) => {
    const field = pathOf(path.map((p) => (typeof p === "object" ? p.key : p)));
    return {
      code: "requestInvalid",
      ...(field && { field }),
      message: field ? `Invalid "${field}": ${message}.` : `${message}.`,
    };
  });
};

/** The arguments sent that the tool doesn't take, which would otherwise be dropped in silence. */
const ignored = (tool: Tool.Any, args: Record<string, unknown>) => {
  const schema: Schema.Top & { fields?: object } = tool.parametersSchema;
  return [
    ...unknownNames(Object.keys(args), Object.keys(schema.fields ?? {}), "argument"),
    ...unknownInside(args, Tool.getJsonSchema(tool), "argument", { closed: true }),
  ];
};

const text = (value: string) => ({ type: "text" as const, text: value });

const failed = (message: string, failure: object) =>
  new CallToolResult({ isError: true, content: [text(message), text(JSON.stringify(failure))] });

type Server = McpServer.McpServer["Service"];
type Handle = Parameters<Server["addTool"]>[0]["handle"];

/**
 * `answered`, telling an agent all there is to know of a call that went wrong, or right but for
 * something: a failure is its message, then the API's JSON of it, and arguments that don't fit are
 * one too, since a protocol error may never reach the model. What was ignored joins the answer's
 * `problems`. The JSON of a failure is text: `structuredContent` has to fit the tool's answer.
 */
const telling = (tool: Tool.Any, sent: unknown, answered: ReturnType<Handle>) => {
  const args = isObject(sent) ? sent : {};
  const extra = ignored(tool, args);
  return Effect.flatMap(Outcome, (held) => {
    const outcome = held ?? {};
    return answered.pipe(
      Effect.map((result) => {
        if (!(result instanceof CallToolResult)) return result;
        const { error } = outcome;
        if (error) {
          const { problems = [], ...details } = error.details ?? {};
          const all = [...problems, ...extra];
          return failed(error.told, {
            error: codeOf(error),
            message: error.message,
            ...details,
            ...(all.length > 0 && { problems: all }),
            ...(error.requestId && { request_id: error.requestId }),
          });
        }
        const answer = result.structuredContent;
        if (result.isError || !extra.length || !isObject(answer)) return result;
        const told = Array.isArray(answer["problems"]) ? answer["problems"] : [];
        const structuredContent = { ...answer, problems: [...told, ...extra] };
        return new CallToolResult({
          structuredContent,
          content: [text(JSON.stringify(structuredContent))],
        });
      }),
      Effect.catchTag("InvalidParams", (error) => {
        outcome.code = INVALID;
        const problems = [...unfit(tool, args), ...extra];
        const message = problems[0]?.message ?? error.message;
        return Effect.succeed(failed(message, { error: INVALID, message, problems }));
      }),
      Effect.provideService(Outcome, outcome),
    );
  });
};

/**
 * The note tools on the server. Effect's middleware can't change an answer, so each tool is
 * registered with a handler that does.
 */
export const NoteTools = Layer.effectDiscard(
  Effect.gen(function* () {
    const server = yield* McpServer.McpServer;
    const addTool: Server["addTool"] = (options) => {
      const tool = Object.values(Notes.tools).find(({ name }) => name === options.tool.name)!;
      return server.addTool({
        ...options,
        handle: (args) => telling(tool, args, options.handle(args)),
      });
    };
    yield* McpServer.registerToolkit(Notes).pipe(
      Effect.provideService(
        McpServer.McpServer,
        Object.create(server, { addTool: { value: addTool } }) as Server,
      ),
    );
  }),
);

/** Names the tool on every request its call makes. */
export const operationMiddleware = McpServer.middleware((effect, { method, target }) =>
  method === "tools/call" ? Effect.provideService(effect, Operation, target) : effect,
).layer;

/**
 * One log line per tool call, under the id of the request that made it, which the call's own
 * requests to the API share. Only for the remote server: a local one reports nothing.
 */
export const callLogging = McpServer.middleware((effect, { method, target, headers }) => {
  if (method !== "tools/call") return effect;
  const requestId = headers[REQUEST_ID_HEADER];
  const outcome: Outcome = {};
  const started = performance.now();
  return effect.pipe(
    Effect.onExit((exit) => {
      const code = outcome.code ?? (Exit.isFailure(exit) ? "internal" : undefined);
      return Effect.annotateLogs(Effect.logInfo("tool"), {
        requestId,
        tool: target,
        ok: code === undefined,
        ...(code !== undefined && { code }),
        durationMs: Math.round(performance.now() - started),
      });
    }),
    Effect.provideService(Outcome, outcome),
    Effect.provideService(RequestId, requestId),
  );
}).layer;
