// Trial (#90): ui-sdk's own checker (`checkPattern`: roles, names, states and the keys of a WAI-ARIA
// pattern) on the app's ui-sdk controls, in the real browser rather than jsdom.
import { beforeAll, expect, test } from "bun:test";

import { describeE2E, useApp } from "@test/e2e/support";
import type { Page } from "playwright-core";

let checker: string;
beforeAll(async () => {
  const build = await Bun.build({
    entrypoints: [Bun.resolveSync("@ui-sdk/core/testing", import.meta.dir)],
    target: "browser",
    define: { "process.env.NODE_ENV": '"development"' },
  });
  if (!build.success) throw new AggregateError(build.logs, "the checker didn't build");
  checker = await build.outputs[0]!.text();
});

/** The checker, served from the app's own origin so its Content-Security-Policy allows it. */
const withChecker = (page: Page) =>
  page.route("**/__ui-sdk-testing.js", (r) =>
    r.fulfill({ body: checker, contentType: "text/javascript" }),
  );

const check = (page: Page, selector: string, pattern: string) =>
  page.evaluate(
    async ([root, name]) => {
      // A path the page serves, imported in the browser.
      const testing = "/__ui-sdk-testing.js";
      const { checkPattern: run } = (await import(testing)) as {
        checkPattern: (e: Element, p: string) => Promise<void>;
      };
      try {
        await run(document.querySelector(root!)!, name!);
        return "ok";
      } catch (e) {
        return String(e);
      }
    },
    [selector, pattern],
  );

describeE2E("ui-sdk patterns", () => {
  const app = useApp();

  test("Activity's controls hold their WAI-ARIA patterns", async () => {
    await app.api.create({ title: "Pattern note", body: "x" });
    const page = await app.open(1280, "/activity");
    await page.getByRole("radiogroup", { name: "Who" }).waitFor();
    await withChecker(page);
    expect(await check(page, '[data-slot="segmented-control"]', "radio-group")).toBe("ok");
    expect(await check(page, '[data-slot="switch"]', "switch")).toBe("ok");
  });

  // Found by the checker: choosing Pin moves the note to Pinned, which remounts its row and its
  // menu's trigger, so focus falls to the body (APG: focus returns to the menu button).
  test.failing("a note's menu holds the menu pattern", async () => {
    await app.api.create({ title: "Menu pattern", body: "x" });
    const page = await app.open(1280);
    await withChecker(page);
    await page.getByRole("button", { name: 'Options for "Menu pattern"' }).click();
    await page.getByRole("menu").waitFor();
    expect(await check(page, '[data-slot="menu-content"]', "menu")).toBe("ok");
  });
});
