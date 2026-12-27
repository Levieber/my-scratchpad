// The HTTP API follows HTTP standards (docs/http.md), and where it doesn't, the departure is written
// down with its endpoints and reason in contracts/http-exceptions.toml. This test keeps both and
// /openapi.json in step: a new route that breaks a rule fails until it follows it or is written down.
import { describe, expect, test } from "bun:test";

import { httpExceptions } from "@test/contracts";

import { openapi } from "@/modules/docs/server/api/openapi";

const METHODS = ["get", "post", "put", "patch", "delete"] as const;

type Operation = {
  method: string;
  path: string;
  endpoint: string;
  parameters: readonly { name: string; in: string }[];
  requestBody?: { content?: Record<string, unknown> };
  responses: Record<string, { headers?: Record<string, unknown> }>;
};

const operations: Operation[] = Object.entries(openapi.paths).flatMap(([path, item]) => {
  const pathParams =
    "parameters" in item && Array.isArray(item.parameters)
      ? (item.parameters as { name: string; in: string }[])
      : [];
  return METHODS.flatMap((method) => {
    const op = (item as Record<string, unknown>)[method] as
      | {
          parameters?: { name: string; in: string }[];
          requestBody?: { content?: Record<string, unknown> };
          responses?: Record<string, { headers?: Record<string, unknown> }>;
        }
      | undefined;
    if (!op) return [];
    return [
      {
        method: method.toUpperCase(),
        path,
        endpoint: `${method.toUpperCase()} ${path}`,
        parameters: [...pathParams, ...(op.parameters ?? [])],
        ...(op.requestBody !== undefined && { requestBody: op.requestBody }),
        responses: op.responses ?? {},
      },
    ];
  });
});

const allEndpoints = new Set(operations.map((o) => o.endpoint));

/** Endpoints that needn't follow `rule`. */
const exempted = (rule: "Location" | "If-Match" | "415") =>
  new Set(httpExceptions().flatMap((e) => (e.exempts === rule ? e.endpoints : [])));

describe("the HTTP standards and openapi.json", () => {
  test("every exception names endpoints that exist", () => {
    for (const { name, endpoints } of httpExceptions()) {
      if (endpoints === "all") continue;
      for (const endpoint of endpoints)
        expect([name, endpoint, allEndpoints.has(endpoint)]).toEqual([name, endpoint, true]);
    }
  });

  test("every 201 response declares Location", () => {
    const skip = exempted("Location");
    const created = operations.filter((op) => "201" in op.responses);
    expect(created.length).toBeGreaterThan(0);
    for (const op of created) {
      if (skip.has(op.endpoint)) continue;
      expect([op.endpoint, op.responses["201"]?.headers?.["Location"]]).toEqual([
        op.endpoint,
        expect.anything(),
      ]);
    }
  });

  test("every operation that changes a note declares If-Match and 412", () => {
    const skip = exempted("If-Match");
    // Any non-GET on /api/notes/{id} or a sub-resource of it (other than /share, which changes
    // the share link rather than the note).
    const noteWrites = operations.filter(
      (op) =>
        op.method !== "GET" &&
        (op.path === "/api/notes/{id}" ||
          (op.path.startsWith("/api/notes/{id}/") && !op.path.startsWith("/api/notes/{id}/share"))),
    );
    expect(noteWrites.length).toBeGreaterThan(0);
    for (const op of noteWrites) {
      if (skip.has(op.endpoint)) continue;
      const hasIfMatch = op.parameters.some((p) => p.in === "header" && p.name === "If-Match");
      expect([op.endpoint, hasIfMatch, Boolean(op.responses["412"])]).toEqual([
        op.endpoint,
        true,
        true,
      ]);
    }
  });

  test("every operation with a request body documents 415 (and Accept-Patch on PATCH)", () => {
    const skip = exempted("415");
    const withBody = operations.filter((op) => op.requestBody !== undefined);
    expect(withBody.length).toBeGreaterThan(0);
    for (const op of withBody) {
      if (skip.has(op.endpoint)) continue;
      expect([op.endpoint, Boolean(op.responses["415"])]).toEqual([op.endpoint, true]);
      if (op.method === "PATCH")
        expect([op.endpoint, op.responses["415"]?.headers?.["Accept-Patch"]]).toEqual([
          op.endpoint,
          expect.anything(),
        ]);
    }
  });

  test("every GET that sends an ETag documents If-None-Match and 304", () => {
    const tagged = operations.filter(
      (op) => op.method === "GET" && Boolean(op.responses["200"]?.headers?.["ETag"]),
    );
    expect(tagged.length).toBeGreaterThan(0);
    for (const op of tagged) {
      const hasInm = op.parameters.some((p) => p.in === "header" && p.name === "If-None-Match");
      expect([op.endpoint, hasInm, Boolean(op.responses["304"])]).toEqual([
        op.endpoint,
        true,
        true,
      ]);
    }
  });

  test("PATCH /api/views/{id} documents application/merge-patch+json beside application/json", () => {
    const patchView = operations.find((op) => op.endpoint === "PATCH /api/views/{id}");
    expect(Object.keys(patchView?.requestBody?.content ?? {}).toSorted()).toEqual([
      "application/json",
      "application/merge-patch+json",
    ]);
  });
});
