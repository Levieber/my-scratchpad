import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { ROOT } from "@test/support";

import { serverOptions } from "@/mcp/server";
import { openapi } from "@/modules/docs/server/api/openapi";
import { VERSION } from "@/shared/domain/version";

const { version } = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));

describe("the version", () => {
  test("is package.json's, and every place that says it reads it", () => {
    expect(VERSION).toBe(version);
    expect(openapi.info.version).toBe(version);
    expect(serverOptions({ url: "http://x" }).version).toBe(version);
  });

  test("is written once: no source file spells out the version as a string", () => {
    const quoted = new RegExp(`["'\`]v?${version.replaceAll(".", "\\.")}["'\`]`);
    const files = (readdirSync(join(ROOT, "src"), { recursive: true }) as string[]).filter((f) =>
      /\.tsx?$/.test(f),
    );
    const found = files.filter((f) => quoted.test(readFileSync(join(ROOT, "src", f), "utf8")));
    expect(found).toEqual([]);
  });
});
