// Trial (#90): the Activity prototype, built from ui-sdk's components, against GET /api/activity.
import { expect, test } from "bun:test";

import { describeE2E, eventually, useApp, violations } from "@test/e2e/support";

describeE2E("activity (prototype)", () => {
  const app = useApp();

  test("lists every write, filters by who with the keyboard, and opens a note", async () => {
    const mine = await app.api.create({ title: "Written by me", body: "x" });
    await app.api.update(mine.id, { body: "y" }, "human");
    await app.api.create({ title: "Written by an agent", body: "x" });
    const page = await app.open(1280, "/activity");
    await page.getByRole("heading", { name: "Activity" }).waitFor();
    const main = page.getByRole("main");
    await main.getByRole("button", { name: "Written by an agent" }).first().waitFor();
    expect(await main.getByText(/^agent created/).count()).toBeGreaterThan(0);

    // A radio group: one tab stop, arrows move and check.
    const who = page.getByRole("radiogroup", { name: "Who" });
    await who.getByRole("radio", { name: "Everyone" }).focus();
    await page.keyboard.press("ArrowRight");
    expect(await who.getByRole("radio", { name: "Me" }).getAttribute("aria-checked")).toBe("true");
    await eventually(async () =>
      expect(await main.getByRole("button", { name: "Written by an agent" }).count()).toBe(0),
    );
    await main.getByText(/^You edited/).waitFor();

    const review = page.getByRole("switch", { name: "Only what isn't reviewed" });
    await review.press("Space");
    expect(await review.getAttribute("aria-checked")).toBe("true");

    await main.getByRole("button", { name: "Written by me" }).first().click();
    await page.getByPlaceholder("Title").waitFor();
    expect(await page.getByPlaceholder("Title").inputValue()).toBe("Written by me");
  }, 20_000);

  for (const width of [320, 390])
    test(`at ${width} px: no sideways scroll, 24 px targets, 16 px fields`, async () => {
      await app.api.create({ title: `A long title an agent wrote at ${width} px, to wrap` });
      const page = await app.open(width, "/activity");
      await page.getByRole("heading", { name: "Activity" }).waitFor();
      await page.getByRole("radiogroup", { name: "Who" }).waitFor();
      expect(await violations(page)).toEqual([]);
    });
});
