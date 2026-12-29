// A sketch as one file to click (`bun run prototype:page`), opened as a published page is: in a
// frame with no origin of its own, so no storage, and nothing it may ask the network for.
import { afterAll, beforeAll, expect } from "bun:test";

import { prototypePage } from "@scripts/prototype-page";
import { openBrowser } from "@test/e2e/browser";
import { describeE2E, eventually, test, watch } from "@test/e2e/support";
import type { Browser } from "playwright-core";

const LOCKED =
  "sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'";
/** Chrome's, when a sketch focuses something before the first click: a frame may not, and nothing is lost. */
const EARLY_FOCUS = "focus-without-user-activation";
const FRAME =
  '<!doctype html><body style="margin:0"><iframe sandbox="allow-scripts" src="/page" style="border:0;width:100%;height:100vh"></iframe>';

describeE2E("a sketch as a page to click", () => {
  let browser: Browser;
  let server: Bun.Server<undefined>;

  beforeAll(async () => {
    const page = await prototypePage(["starter"]);
    server = Bun.serve({
      port: 0,
      hostname: "127.0.0.1",
      fetch(request) {
        const html = { "content-type": "text/html" };
        const { pathname } = new URL(request.url);
        if (pathname === "/page")
          return new Response(page, { headers: { ...html, "content-security-policy": LOCKED } });
        // Chrome asks for the icon by itself.
        return pathname === "/"
          ? new Response(FRAME, { headers: html })
          : new Response(null, { status: 204 });
      },
    });
    browser = await openBrowser();
    watch(browser);
  }, 30_000);

  afterAll(async () => {
    await browser?.close();
    await server?.stop(true);
  });

  test("it works in a locked frame, in every state and theme, and fits a phone", async () => {
    for (const width of [1280, 320]) {
      const page = await browser.newPage({ viewport: { width, height: 800 } });
      page.setDefaultTimeout(8000);
      const problems: string[] = [];
      page.on("pageerror", (error) => problems.push(error.message));
      page.on("console", (message) => {
        if (message.type() === "error" && !message.text().includes(EARLY_FOCUS))
          problems.push(message.text());
      });
      await page.goto(server.url.href);
      const sketch = page.frameLocator("iframe");
      const item = sketch.getByRole("button", { name: "Release checklist" }).first();
      await item.waitFor();

      await sketch.getByRole("radio", { name: "empty" }).click();
      await sketch.getByText("Nothing here yet.").waitFor();
      await sketch.getByRole("radio", { name: "full" }).click();
      await item.waitFor();

      const root = sketch.locator("html");
      await sketch.getByRole("radio", { name: "Dark" }).click();
      await eventually(async () => expect(await root.getAttribute("data-theme")).toBe("dark"));

      expect(await root.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
      expect(problems).toEqual([]);
      await page.close();
    }
  }, 30_000);
});
