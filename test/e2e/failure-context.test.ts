// What a failing browser test leaves behind (failure-context.ts).
import { expect } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { failureContext } from "@test/e2e/failure-context";
import { describeE2E, test, useApp } from "@test/e2e/support";

describeE2E("a failing browser test", () => {
  const app = useApp();

  test("says where its page was and what went wrong there, and keeps what it showed", async () => {
    const page = await app.open();
    await page.evaluate(() => console.error("the list broke"));
    await page.evaluate(() => fetch("/api/notes/nothing-here"));
    const dir = mkdtempSync(join(tmpdir(), "pad-context-"));
    const said = await failureContext("a name: with / marks", [app.browser], app.server.logs, dir);
    for (const part of [
      "/notes",
      "the list broke",
      "404 GET /api/notes/nothing-here",
      "focused:",
      dir,
    ])
      expect(said).toContain(part);
    const kept = join(dir, "a-name-with-marks");
    expect(existsSync(join(kept, "page-1.png"))).toBe(true);
    expect(readFileSync(join(kept, "page-1.aria.yml"), "utf8")).toContain("navigation");
    rmSync(dir, { recursive: true, force: true });
  });
});
