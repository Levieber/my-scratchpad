// Before the app's code is here the page still shows its frame: first the static one in
// index.html, then, for a page that is a chunk of its own, that page's placeholder.
import { expect } from "bun:test";

import { describeE2E, test, useApp } from "@test/e2e/support";
import type { BrowserContext, Route } from "playwright-core";

/**
 * Holds the script requests of the context until the release: all of them, or, with `entry`, all
 * but the first (the page's own entry, so what it loads later is what waits).
 */
async function holdScripts(context: BrowserContext, entry = false) {
  let first = entry;
  let release!: () => void;
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  await context.route(/\.js(\?.*)?$/, async (route: Route) => {
    if (first) first = false;
    else await released;
    await route.fallback().catch(() => {});
  });
  return release;
}

describeE2E("first paint", () => {
  const app = useApp();

  test("the page draws its frame before any script has run, and the app replaces it", async () => {
    const context = await app.context();
    const release = await holdScripts(context);
    const page = await context.newPage();
    await page.goto("/notes", { waitUntil: "commit" });
    const boot = page.locator(".boot");
    await boot.waitFor();
    expect(await page.locator(".boot-rail").isVisible()).toBe(true);
    expect(await page.locator("[data-slot=pad-rail]").count()).toBe(0);
    release();
    await page.locator("[data-slot=pad-rail]").waitFor();
    await boot.waitFor({ state: "detached" });
  });

  test("a phone's frame leaves the rail out", async () => {
    const context = await app.context(390);
    await holdScripts(context);
    const page = await context.newPage();
    await page.goto("/notes", { waitUntil: "commit" });
    await page.locator(".boot-page").waitFor();
    expect(await page.locator(".boot-rail").isVisible()).toBe(false);
  });

  test("a page's chunk is held by that page's header and rows", async () => {
    const context = await app.context();
    // The app's entry loads; what it loads later (a page's chunk) is held.
    const release = await holdScripts(context, true);
    const page = await context.newPage();
    await page.goto("/trash", { waitUntil: "commit" });
    const holder = page.locator("main[data-slot=pad-page]").filter({
      has: page.locator("[data-slot=pad-skeleton][data-shape=rows]"),
    });
    await holder.waitFor();
    expect(await holder.locator("[data-slot=pad-page-header]").count()).toBe(1);
    release();
    await page.getByRole("heading", { name: "Recently deleted" }).waitFor();
    await holder.waitFor({ state: "detached" });
  });
});
