// A quick look at the app in use, for whoever is changing it: `bun run test:quick`. It checks
// nothing, so a run of the tests skips it. It is here ready to change, with its types checked: put
// what you want to see in "Change this", run it, and take the change back before you commit
// (`git restore test/e2e/quick.test.ts`), or every branch would conflict over it.
//
// It is the app as it ships, on a busy workspace, with the processor slowed to stand for a phone's.
// Each line it prints is one event and how long the app took to show what it did; those under 16 ms
// aren't listed.
import { describe } from "bun:test";

import { warnIfBusy } from "@scripts/busy-machine";
import { fillWorkspace, sizeOf } from "@scripts/busy-workspace";
import { describeE2E, test, useApp } from "@test/e2e/support";
import { memoryBucket } from "@test/support";
import type { Page } from "playwright-core";

// Change this.
const WIDTH = 390;
const TIMES_SLOWER = 4;
/** As the options of `bun run measure` say it: `{ notes: "2000" }` for as many more. */
const SIZE = sizeOf({})!;
const use = async (page: Page) => {
  await page.getByRole("combobox", { name: "Search" }).pressSequentially("storage", { delay: 100 });
};

(process.env["QUICK"] ? describeE2E : describe.skip)("a quick look", () => {
  const app = useApp({ bucket: memoryBucket().bucket });
  test("how long each event takes to show", async () => {
    await warnIfBusy();
    await fillWorkspace(app.call, SIZE);
    const page = await app.open(WIDTH);
    const browser = await page.context().newCDPSession(page);
    await browser.send("Emulation.setCPUThrottlingRate", { rate: TIMES_SLOWER });
    page.on("console", (line) => console.log(line.text()));
    await page.evaluate(() => {
      const events = { type: "event", durationThreshold: 16 };
      new PerformanceObserver((list) => {
        for (const { name, duration } of list.getEntries()) console.log(`${name} ${duration} ms`);
      }).observe(events);
    });
    await use(page);
    // The browser reports an event only after it was shown.
    await page.waitForTimeout(500);
  }, 60_000);
});
