// Settings' time zone: what today means in a search, from the device's zone or one chosen here.
import { expect, test } from "bun:test";

import { patternProblems } from "@test/e2e/a11y";
import { describeE2E, eventually, useApp } from "@test/e2e/support";
import type { Page } from "playwright-core";

const picker = (page: Page) => page.getByRole("button", { name: /^Time zone/ });

const pick = async (page: Page, find: string, name: string | RegExp) => {
  await picker(page).click();
  await page.getByRole("searchbox", { name: "Find a time zone" }).fill(find);
  await page.getByRole("radio", { name, exact: true }).click();
};

describeE2E("time zone", () => {
  const app = useApp();

  test("a chosen zone is remembered and sent with a search that reads the day", async () => {
    const page = await app.open(1280, "/settings");
    expect(await picker(page).textContent()).toContain("Automatic");
    await pick(page, "tokyo", "Asia/Tokyo");
    await page.reload();
    await eventually(async () => expect(await picker(page).textContent()).toContain("Asia/Tokyo"));

    const asked: string[] = [];
    page.on("request", (r) => {
      const url = new URL(r.url());
      if (url.pathname === "/api/notes" && url.searchParams.get("q"))
        asked.push(url.searchParams.get("tz") ?? "");
    });
    await page
      .getByRole("searchbox", { name: "Search" })
      .or(page.getByRole("combobox", { name: "Search" }))
      .fill("#due<today");
    await eventually(async () => expect(asked).toContain("Asia/Tokyo"));
  });

  test("Automatic goes back to the device's zone", async () => {
    const page = await app.open(1280, "/settings");
    await pick(page, "tokyo", "Asia/Tokyo");
    await pick(page, "", /^Automatic/);
    expect(await picker(page).textContent()).toContain("Automatic");
  });

  test("the picker holds its patterns", async () => {
    const page = await app.open(1280, "/settings");
    await picker(page).click();
    // Narrowed: the check walks every radio with the arrow keys.
    await page.getByRole("searchbox", { name: "Find a time zone" }).fill("europe/l");
    expect(
      await patternProblems(page, '[role=radiogroup][aria-label="Time zones"]', "radio-group"),
    ).toEqual([]);
    expect(await patternProblems(page, "[role=dialog]", "dialog")).toEqual([]);
  });
});
