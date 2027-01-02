// What a picture is trusted for: a scrollbar in the wrong place is seen only where bars are drawn,
// and the README's pictures stay the same because they aren't, unless a shot asks.
import { afterAll, expect } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { type Shot, shoot } from "@scripts/screenshots";
import { describeE2E, test } from "@test/e2e/support";
import type { Api } from "@test/support";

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

  const edit = (name: string, note: string, after?: () => Promise<void>): Shot => ({
    name,
    path: "/",
    act: async (page) => {
      await page.evaluate(async (id) => {
        await fetch(`/api/notes/${id}/append`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ text: "more" }),
        });
      }, note);
      await after?.();
    },
  });
  const seedPair = async (api: Api) => {
    const [a, b] = await Promise.all([
      api<{ id: string }>("POST", "/api/notes", { title: "Lisbon" }),
      api<{ id: string }>("POST", "/api/notes", { title: "Porto" }),
    ]);
    return { a: a.id, b: b.id };
  };
  const sharedPattern =
    /The shots "first" and "second" both edit the note .+: give each a note of its own from `seed`/;

  test("shots that run at once may each edit a note of their own, and never the same one", async () => {
    const apart = await shoot(
      { seed: seedPair, shots: ({ a, b }) => [edit("lisbon", a), edit("porto", b)] },
      out,
    );
    expect(apart).toHaveLength(2);
    await expect(
      shoot({ seed: seedPair, shots: ({ a }) => [edit("first", a), edit("second", a)] }, out),
    ).rejects.toThrow(sharedPattern);
  }, 30_000);

  test("two shots editing the same note are named even when one fails in act", async () => {
    const bothSent = Promise.withResolvers<void>();
    let sent = 0;
    const waitBoth = async () => {
      if (++sent === 2) bothSent.resolve();
      await bothSent.promise;
    };
    await expect(
      shoot(
        {
          seed: seedPair,
          shots: ({ a }) => [
            edit("first", a, waitBoth),
            edit("second", a, async () => {
              await waitBoth();
              throw new Error("conflict in act");
            }),
          ],
        },
        out,
      ),
    ).rejects.toThrow(sharedPattern);
  }, 30_000);

  test("sequential shots may edit the same note", async () => {
    const sequential = await shoot(
      {
        seed: seedPair,
        now: "2027-01-02T12:00:00Z",
        shots: ({ a }) => [edit("first", a), edit("second", a)],
      },
      out,
    );
    expect(sequential).toHaveLength(2);
  }, 30_000);
});
