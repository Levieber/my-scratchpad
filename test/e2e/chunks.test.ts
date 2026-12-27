// The PWA as it ships: in chunks (scripts/builds.ts), what opens later loaded when it opens, so a
// browser doesn't run code it may never need. Offline it must still open: the page names those
// chunks as prefetches (app/server/pages.ts), and the service worker caches them before they are used.
import { expect } from "bun:test";

import { describeE2E, eventually, openNote, test, useApp } from "@test/e2e/support";

describeE2E("the PWA in chunks", () => {
  const app = useApp();

  // With the page's clock stopped, whatever holds the code back for a time holds it for good.
  test("a page whose code loads when opened shows as soon as it arrives", async () => {
    const page = await app.open(1280, "/notes");
    await page.clock.install();
    // React keeps the timers it finds when it loads, so the clock is there first.
    await page.reload();
    await page.getByRole("navigation", { name: "Notes" }).waitFor();
    await page.clock.pauseAt(Date.now() + 60_000);
    await page.getByRole("link", { name: "Trash" }).click();
    await page.getByRole("heading", { name: "Trash", level: 1 }).waitFor();
  });

  test("the Read view, History and Settings open offline, though never opened online", async () => {
    await app.api.create({ body: "Chunked\n\n- [ ] a box" });
    // Service workers allowed, unlike the other tests' contexts.
    const context = await app.browser.newContext({ baseURL: app.server.url.href, locale: "en-US" });
    const page = await context.newPage();
    await page.goto("/notes");
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    // The device's next visit: the worker answers now, and caches what the page prefetches.
    await page.reload();
    await page.getByRole("navigation", { name: "Notes" }).waitFor();
    const lazy = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLLinkElement>("link[rel=prefetch]")].map(
        (l) => new URL(l.href).pathname,
      ),
    );
    expect(lazy.length).toBeGreaterThanOrEqual(4);
    await eventually(
      async () =>
        expect(
          await page.evaluate(
            async (paths) => (await Promise.all(paths.map((p) => caches.match(p)))).every(Boolean),
            lazy,
          ),
        ).toBe(true),
      10_000,
    );

    await context.setOffline(true);
    await openNote(page, "Chunked");
    // The Read view's renderer is a chunk of its own.
    await page.getByRole("checkbox", { name: "a box" }).waitFor();
    // So is History, which says so itself: its revisions were never fetched online.
    await page.getByRole("button", { name: "History" }).click();
    await page.getByText("History needs a connection.").waitFor();
    await page.getByRole("link", { name: "Settings" }).click();
    await page.getByRole("heading", { name: "Settings" }).waitFor();
    await context.close();
  }, 30_000);
});
