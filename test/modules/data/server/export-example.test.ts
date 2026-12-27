// The example in contracts/export-format.md is what other programs are written from, so it is an
// archive like any other: it imports whole, and the server exports the same fields and values.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { memoryBucket, ROOT, type TestServer, testServer } from "@test/support";

import type { ExportArchive } from "@/modules/data/domain/archive";

const spec = readFileSync(join(ROOT, "contracts/export-format.md"), "utf8");
const example = JSON.parse(/```json\n([\s\S]*?)```/.exec(spec)![1]!) as ExportArchive;

let server: TestServer;
beforeAll(async () => {
  server = await testServer({ bucket: memoryBucket().bucket });
});
afterAll(() => server.stop());

/** What this server says of itself, and of the bytes it was sent, isn't the example's. */
const comparable = (archive: ExportArchive) => ({
  ...archive,
  exported_at: "",
  source: { app_version: "" },
  files: archive.files.map((file) => ({ ...file, bytes: 0, sha256: "", created_at: "" })),
});

test("the export format's example imports whole, and is exported as it was", async () => {
  // An archive lists its files without their bytes, so they are sent first.
  for (const { id, name } of example.files) {
    const query = new URLSearchParams({ id, name });
    const sent = await fetch(new URL(`/api/files?${query}`, server.url), {
      method: "POST",
      body: "%PDF-1.7",
    });
    expect(sent.status).toBe(201);
  }
  const imported = await fetch(new URL("/api/import", server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(example),
  });
  expect(await imported.json()).toMatchObject({
    created: 1,
    failed: [],
    views: { created: 1 },
    pins: { created: 1 },
    activity: { created: 1 },
  });
  const exported = await fetch(new URL("/api/export", server.url));
  expect(comparable((await exported.json()) as ExportArchive)).toEqual(comparable(example));
});
