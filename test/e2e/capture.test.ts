// What a picture is trusted for: a scrollbar in the wrong place is seen only where bars are drawn,
// and the README's pictures stay the same because they aren't, unless a shot asks.
import { afterAll, expect } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { type Shot, shoot } from "@scripts/screenshots";
import { describeE2E, test } from "@test/e2e/support";

describeE2E("pictures of a screen", () => {
  const out = mkdtempSync(join(tmpdir(), "pad-capture-"));
  afterAll(() => rmSync(out, { recursive: true, force: true }));

  test("a shot has scrollbars only when it asks for them", async () => {
    const room: Record<string, number> = {};
    const shot = (name: string, scrollbars?: boolean): Shot => ({
      name,
      path: "/",
      ...(scrollbars !== undefined && { scrollbars }),
      act: async (page) => {
        room[name] = await page.evaluate(() => {
          const box = document.createElement("div");
          box.style.cssText = "width:100px;height:100px;overflow-y:scroll";
          document.body.append(box);
          return box.offsetWidth - box.clientWidth;
        });
      },
    });
    const files = await shoot({ shots: [shot("without"), shot("with", true), shot("after")] }, out);
    expect(files).toHaveLength(3);
    expect(room).toEqual({ without: 0, with: expect.any(Number), after: 0 });
    expect(room["with"]).toBeGreaterThan(0);
  }, 30_000);
});
