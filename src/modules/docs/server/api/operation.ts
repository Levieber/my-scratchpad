// One method of a route, declared once: what it takes and answers are schemas, which check the
// requests (app/server/http.ts `asked`), type the answers (`answered`) and write its description.
import type * as Schema from "effect/Schema";

import type { Ruled } from "@/shared/domain/rules";

import { jsonSchema } from "./from-domain";
import { error, json, unsupportedMediaType } from "./parts";

export type Operation<In = unknown, Out = unknown> = {
  id: string;
  summary: string;
  description?: string;
  deprecated?: true;
  /** Anyone may call it, signed in or not. */
  open?: true;
  parameters?: readonly object[];
  takes?: Schema.ConstraintDecoder<In>;
  /**
   * The rule each wrong field breaks, or how to tell it from what was sent; `body`, a body that is
   * no object, and any other field.
   */
  rules?: { [Field in keyof In]?: Ruled | ((sent: unknown) => Ruled) } & { body: Ruled };
  gives: {
    status: 200 | 201 | 204;
    what: string;
    as?: Schema.Schema<Out>;
    /** What its Location header names. */
    location?: string;
  };
  refuses?: Record<number, string>;
};

export const operation = <In = never, Out = never>(declared: Operation<In, Out>) => declared;

/** Each method of a path as the API's description has it. */
export const described = (operations: Record<string, Omit<Operation, "rules">>) =>
  Object.fromEntries(
    Object.entries(operations).map(([method, { gives, takes, ...op }]) => [
      method,
      {
        operationId: op.id,
        summary: op.summary,
        ...(op.description && { description: op.description }),
        ...(op.deprecated && { deprecated: true }),
        ...(op.open && { security: [{}] }),
        ...(op.parameters && { parameters: op.parameters }),
        ...(takes && { requestBody: { required: true, ...json(jsonSchema(takes)) } }),
        responses: {
          [gives.status]: {
            description: gives.what,
            ...(gives.location && {
              headers: { Location: { description: gives.location, schema: { type: "string" } } },
            }),
            ...(gives.as && json(jsonSchema(gives.as))),
          },
          ...Object.fromEntries(
            Object.entries(op.refuses ?? {}).map(([status, why]) => [status, error(why)]),
          ),
          ...(takes && { 415: unsupportedMediaType(["application/json"]) }),
        },
      },
    ]),
  );
