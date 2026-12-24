// What is wrong with a request answered all the same: a parameter or a field the API doesn't have,
// told by the API's own description, and a search that can't be read as it was meant. It goes in a
// header, since a list has no place for it, and in the body too where a note or a view is answered.
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";

import { openapi, searchParam } from "@/modules/docs/server/api/openapi";
import { queryProblems } from "@/modules/search/domain/query-problems";
import { isObject } from "@/modules/views/domain/layouts";
import { type Problem, PROBLEMS_HEADER } from "@/shared/domain/problems";
import { type JsonSchema, unknownInside, unknownNames } from "@/shared/domain/unknown-names";

type Parameter = { name?: string; in?: string };
type Operation = {
  parameters?: readonly Parameter[];
  requestBody?: { content: Record<string, { schema: JsonSchema }> };
};

const schemas = openapi.components.schemas as unknown as Record<string, JsonSchema>;

const propertiesOf = (schema: JsonSchema): string[] => {
  if (schema.$ref) return propertiesOf(schemas[schema.$ref.split("/").at(-1)!]!);
  const parts = [...(schema.allOf ?? []), ...(schema.oneOf ?? []), ...(schema.anyOf ?? [])];
  return [...Object.keys(schema.properties ?? {}), ...parts.flatMap(propertiesOf)];
};

/** The parameters and the body's fields an operation has; undefined for one that isn't described. */
export const describedBy = (path: string, method: string) => {
  const paths = openapi.paths as unknown as Record<string, Record<string, Operation> & Operation>;
  const operations = paths[path.replace(/:(\w+)/g, "{$1}")];
  const operation = operations?.[method.toLowerCase()];
  if (!operation) return undefined;
  const parameters = [...(operations.parameters ?? []), ...(operation.parameters ?? [])];
  const body = Object.entries(operation.requestBody?.content ?? {}).find(([type]) =>
    type.endsWith("json"),
  )?.[1];
  return {
    params: parameters.flatMap((p) => (p.in === "query" && p.name ? [p.name] : [])),
    searches: parameters.includes(searchParam),
    fields: body ? propertiesOf(body.schema) : [],
    schema: body?.schema,
  };
};

/** The body's fields of the request being answered, and what was found wrong with those sent. */
const Body = Context.Reference<
  { fields: readonly string[]; schema: JsonSchema | undefined; problems: Problem[] } | undefined
>("pad/RequestBody", { defaultValue: () => undefined });

/** Notes the fields of a JSON body the endpoint doesn't have; called where a body is read. */
export const noteFields = (sent: unknown) =>
  Effect.map(Body, (body) => {
    if (body?.schema && body.fields.length && isObject(sent))
      body.problems.push(
        ...unknownNames(Object.keys(sent), body.fields, "field"),
        ...unknownInside(sent, body.schema, "field", { named: schemas }),
      );
  });

/** What is wrong with the body of the request being answered, for an answer that says it too. */
export const bodyProblems = Effect.map(Body, (body) => body?.problems ?? []);

/** What a proxy takes in one header, far below its usual 8 kB for all of them. */
const MOST = 3000;

/** The problems as ASCII JSON, as a header has to be; the first ones, when all are too long. */
const headerOf = (problems: readonly Problem[]): string => {
  const text = JSON.stringify(problems).replace(
    /[\u007f-\uffff]/g,
    (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`,
  );
  return text.length > MOST && problems.length > 1 ? headerOf(problems.slice(0, -1)) : text;
};

/** `handler`, its answer telling what was wrong with the request. */
export const telling = <E, R>(
  described: ReturnType<typeof describedBy>,
  handler: Effect.Effect<HttpServerResponse.HttpServerResponse, E, R>,
) =>
  Effect.gen(function* () {
    if (!described) return yield* handler;
    const req = yield* HttpServerRequest.HttpServerRequest;
    const params = new URL(req.originalUrl).searchParams;
    const body = { fields: described.fields, schema: described.schema, problems: [] as Problem[] };
    const response = yield* Effect.provideService(handler, Body, body);
    const problems = [
      ...unknownNames(params.keys(), described.params, "parameter"),
      ...(described.searches ? queryProblems(params.get("q") ?? "") : []),
      ...body.problems,
    ];
    return problems.length
      ? HttpServerResponse.setHeader(response, PROBLEMS_HEADER, headerOf(problems))
      : response;
  });
