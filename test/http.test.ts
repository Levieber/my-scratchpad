// docs/http.md is the contract that the HTTP API follows HTTP standards, and where it doesn't,
// the departure is written down with its endpoints and reason. This test keeps docs/http.md and
// /openapi.json in step: a new route that breaks a rule fails until it follows it or is written down.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { ROOT } from "@test/support";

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
const quoted = (cell: string) => [...cell.matchAll(/`([^`]+)`/g)].map((m) => m[1]!);

/** The rows of the Exceptions table in docs/http.md, each cell trimmed. */
function exceptions(): string[][] {
  const doc = readFileSync(join(ROOT, "docs/http.md"), "utf8");
  const section = doc.split(/^## /m).find((s) => s.startsWith("Exceptions\n"));
  if (!section) throw new Error('docs/http.md has no "## Exceptions"');
  return section
    .split("\n")
    .filter((line) => line.startsWith("|"))
    .slice(2)
    .map((line) =>
      line
        .slice(1, -1)
        .split("|")
        .map((cell) => cell.trim()),
    );
}

/** Endpoints exempted by exception rows matching `rule`. */
function exempted(rule: RegExp) {
  return new Set(
    exceptions()
      .filter(([name]) => rule.test(name ?? ""))
      .flatMap(([, , endpoints]) => quoted(endpoints ?? "")),
  );
}

describe("docs/http.md and openapi.json", () => {
  test("every exception row has a reason and every endpoint it names exists", () => {
    const rows = exceptions();
    expect(rows.length).toBeGreaterThan(0);
    for (const [name, standard, endpoints, reason] of rows) {
      expect([name, standard, reason]).toEqual([
        expect.stringMatching(/\S/),
        expect.stringMatching(/RFC \d+/),
        expect.stringMatching(/\S/),
      ]);
      if (endpoints === "all") continue;
      const named = quoted(endpoints ?? "");
      expect([name, named.length > 0]).toEqual([name, true]);
      for (const endpoint of named)
        expect([name, endpoint, allEndpoints.has(endpoint)]).toEqual([name, endpoint, true]);
    }
  });

  test("every 201 response declares Location", () => {
    const skip = exempted(/^No Location\b/i);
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
    const skip = exempted(/^No If-Match\b/i);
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
    const skip = exempted(/^No 415\b/i);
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
