// Notes kept on screen while a new sort, search or Space loads are marked as not the answer yet:
// dimmed, the region busy, a bar at the top, and nothing moves when it shows or goes. The next
// page of the same search and the 5 s poll are no such wait.
import { expect } from "bun:test";

import { contrastProblems } from "@test/e2e/a11y";
import { failedNotice } from "@test/e2e/steps";
import {
  describeE2E,
  eventually,
  failing,
  holdNext,
  openNote,
  poll,
  test,
  useApp,
} from "@test/e2e/support";
import type { Page } from "playwright-core";

const REGION = "[data-slot=pad-notes-region]";

describeE2E("stale notes while a new answer loads", () => {
  const app = useApp();

  const seed = async (tag: string, count = 6) => {
    for (let i = 0; i < count; i++)
      await app.api.create({
        title: `${tag} ${i}`,
        body: "x",
        tags: [tag, `due:${new Date(Date.UTC(2026, 0, count - i)).toISOString().slice(0, 10)}`],
      });
  };

  /** Where the region's top sits, how tall it is, and whether it is dimmed and busy. */
  const state = (page: Page, within = "body") =>
    page
      .locator(within)
      .locator(REGION)
      .first()
      .evaluate((el) => ({
        busy: el.getAttribute("aria-busy"),
        dimmed: Number(getComputedStyle(el.children[1]!).opacity) < 1,
        bar: document.querySelector("[data-slot=pad-stale-bar][data-phase=loading]") !== null,
        // Whether it sits in this region (a view in a note) rather than in the page's chrome.
        barInRegion: el.querySelector("[data-slot=pad-stale-bar]") !== null,
        // What the indicator itself takes: its box's height, and how far it pushes the notes down.
        room: el.children[0]!.getBoundingClientRect().height,
        pushed: el.children[1]!.getBoundingClientRect().top - el.getBoundingClientRect().top,
        height: el.getBoundingClientRect().height,
        top: el.getBoundingClientRect().top,
      }));

  for (const layout of ["list", "grid", "table", "board", "sections", "pages"] as const)
    test(`the main list as a ${layout}: old notes dimmed and busy, moving nothing, then the new ones`, async () => {
      await seed("stalemain");
      const page = await app.open(1280, `/?q=%23stalemain&layout=${layout}&sort=due`);
      await page.getByText("stalemain 0").first().waitFor();
      const before = await state(page);
      expect(before).toMatchObject({ busy: "false", dimmed: false, bar: false });

      const held = await holdNext(page);
      await page.getByRole("button", { name: /^Sort/ }).click();
      await page
        .getByRole("dialog", { name: "Sort order" })
        .getByRole("radio", { name: "Descending" })
        .click();
      await held.started;
      await eventually(async () => expect((await state(page)).dimmed).toBe(true));
      const during = await state(page);
      expect(during).toMatchObject({ dimmed: true, bar: true, barInRegion: false });
      // The bar is the page's, along the seam under its header and toolbar: over no notes.
      const seam = await page.evaluate(() => {
        const bar = document.querySelector("[data-slot=pad-stale-bar]")!.getBoundingClientRect();
        const body = document.querySelector("[data-slot=pad-page-body]")!.getBoundingClientRect();
        return { barBottom: bar.bottom, bodyTop: body.top };
      });
      expect(seam.barBottom).toBeLessThanOrEqual(seam.bodyTop + 1);
      // The words come a moment after the bar, over the dimmed notes.
      const label = page.locator("[data-slot=pad-stale-label]");
      await eventually(async () =>
        expect(await label.evaluate((e) => getComputedStyle(e).opacity)).toBe("1"),
      );
      expect(await label.innerText()).toBe("Loading…");
      expect(during).toMatchObject({ room: 0, pushed: 0, top: before.top });
      // The grid and the pages re-flow by themselves on a re-sort (a card's wrap, each page's own
      // sub-pages asked again), so their height is no measure of the indicator alone.
      if (layout !== "grid" && layout !== "pages") expect(during.height).toBe(before.height);

      await held.release();
      await eventually(async () => expect((await state(page)).busy).toBe("false"));
      await eventually(async () => expect((await state(page)).dimmed).toBe(false));
      const after = await state(page);
      expect(after).toMatchObject({ bar: false, room: 0, pushed: 0 });
      if (layout !== "grid" && layout !== "pages") expect(after.height).toBe(before.height);
    });

  test("an answer that comes at once still finishes the bar: a sweep, then a fade", async () => {
    await seed("stalefast");
    const page = await app.open(1280, "/?q=%23stalefast&layout=list&sort=due");
    await page.getByText("stalefast 0").first().waitFor();
    await page.evaluate(() => {
      const seen: string[] = [];
      (window as unknown as { phases: string[] }).phases = seen;
      const bar = document.querySelector("main [data-slot=pad-stale-bar]")!;
      seen.push(bar.getAttribute("data-phase")!);
      new MutationObserver(() => seen.push(bar.getAttribute("data-phase")!)).observe(bar, {
        attributes: true,
        attributeFilter: ["data-phase"],
      });
    });
    await page.getByRole("button", { name: /^Sort/ }).click();
    await page
      .getByRole("dialog", { name: "Sort order" })
      .getByRole("radio", { name: "Descending" })
      .click();
    await eventually(async () =>
      expect(await page.evaluate(() => (window as unknown as { phases: string[] }).phases)).toEqual(
        ["idle", "loading", "done", "idle"],
      ),
    );
  });

  test("a view embedded in a note, limited to 3 of 6, is marked too", async () => {
    await seed("stalembed");
    await app.api.create({
      title: "Stale dashboard",
      body: "```pad-view\nquery: #stalembed\nlayout: table\nlimit: 3\n```",
    });
    const page = await app.open();
    await openNote(page, "Stale dashboard");
    const embedded = page.getByRole("region", { name: "Embedded view: #stalembed" });
    // Its notes, not only its region: that isn't busy while it first loads, and is taller then.
    await embedded.getByText("stalembed 5").waitFor();
    const before = await state(page, "[aria-label^='Embedded view']");
    const held = await holdNext(page);
    await embedded.getByRole("button", { name: /^Sort/ }).click();
    await page
      .getByRole("dialog", { name: "Sort order" })
      .getByRole("radio", { name: "Due", exact: true })
      .click();
    await held.started;
    await eventually(async () =>
      expect((await state(page, "[aria-label^='Embedded view']")).dimmed).toBe(true),
    );
    const during = await state(page, "[aria-label^='Embedded view']");
    // The bar is the view's own, along the line under its header, over none of its notes.
    expect(during).toMatchObject({
      dimmed: true,
      bar: true,
      barInRegion: false,
      height: before.height,
    });
    const line = await embedded.evaluate((box) => {
      const bar = box.querySelector("[data-slot=pad-stale-bar]")!.getBoundingClientRect();
      const header = box.querySelector("header")!.getBoundingClientRect();
      const region = box.querySelector("[data-slot=pad-notes-region]")!.getBoundingClientRect();
      return {
        barTop: bar.top,
        barBottom: bar.bottom,
        headerBottom: header.bottom,
        regionTop: region.top,
        width: bar.width,
        box: box.clientWidth,
      };
    });
    expect(Math.abs(line.barTop - (line.headerBottom - 1))).toBeLessThan(1.5);
    expect(line.barBottom).toBeLessThanOrEqual(line.regionTop);
    expect(line.width).toBe(line.box);
    expect(await embedded.locator("[data-slot=pad-stale-bar]").count()).toBe(1);
    await held.release();
    await eventually(async () =>
      expect((await state(page, "[aria-label^='Embedded view']")).busy).toBe("false"),
    );
  }, 25_000);

  test("offline, a new sort never leaves the old notes dimmed and busy: the read fails into the offline warning", async () => {
    await seed("staleoff");
    const context = await app.context(1280);
    const page = await context.newPage();
    await page.goto("/?q=%23staleoff&layout=list&sort=due");
    await page.getByText("staleoff 0").first().waitFor();
    await context.setOffline(true);
    await page.getByText("offline", { exact: true }).waitFor({ timeout: 15_000 });
    await page.getByRole("button", { name: /^Sort/ }).click();
    await page
      .getByRole("dialog", { name: "Sort order" })
      .getByRole("radio", { name: "Descending" })
      .click();
    await page.locator("[data-slot=pad-offline-notice]").first().waitFor();
    await eventually(async () =>
      expect(await state(page)).toMatchObject({ busy: "false", dimmed: false, bar: false }),
    );
    await context.setOffline(false);
  }, 40_000);

  test("a new sort the server fails ends its wait, and the notice is what is left", async () => {
    await seed("stalefail");
    const context = await app.context(1280);
    const page = await context.newPage();
    await page.goto("/?q=%23stalefail&layout=list&sort=due");
    await page.getByText("stalefail 0").first().waitFor();
    const heal = await failing(context);
    await page.getByRole("button", { name: /^Sort/ }).click();
    await page
      .getByRole("dialog", { name: "Sort order" })
      .getByRole("radio", { name: "Descending" })
      .click();
    await failedNotice(page).waitFor({ timeout: 20_000 });
    await eventually(async () =>
      expect(await state(page)).toMatchObject({ busy: "false", dimmed: false, bar: false }),
    );
    await heal();
    await eventually(async () => expect(await failedNotice(page).count()).toBe(0), 15_000);
    await page.getByText("stalefail 0").first().waitFor();
  }, 45_000);

  test("the next page, and the poll, never dim what is shown", async () => {
    await seed("stalepage", 60);
    const page = await app.open(1280, "/?q=%23stalepage&layout=list");
    await page.getByText("stalepage 59").first().waitFor();
    // The next page loads by itself as its end nears, or by the button: held either way.
    const held = await holdNext(page, /\/api\/notes\?.*limit=100/);
    await page
      .getByRole("button", { name: "Load more" })
      .dispatchEvent("click", undefined, { timeout: 1000 })
      .catch(() => {});
    await held.started;
    expect(await state(page)).toMatchObject({ busy: "false", dimmed: false, bar: false });
    await held.release();

    const slow = await holdNext(page);
    await poll(page);
    await slow.started;
    expect(await state(page)).toMatchObject({ busy: "false", dimmed: false, bar: false });
    await slow.release();
  }, 25_000);

  for (const scheme of ["light", "dark"] as const)
    for (const width of [320, 1280])
      test(`dimmed notes stay legible in ${scheme} at ${width} px`, async () => {
        await seed(`stalecontrast${scheme}${width}`);
        const page = await (await app.context(width)).newPage();
        await page.emulateMedia({ colorScheme: scheme });
        await page.goto(`/?q=%23stalecontrast${scheme}${width}&layout=list`);
        await page.getByText(`stalecontrast${scheme}${width} 0`).first().waitFor();
        const held = await holdNext(page);
        await page.getByRole("button", { name: /^Sort/ }).click();
        await page
          .getByRole("dialog", { name: "Sort order" })
          .getByRole("radio", { name: "Due", exact: true })
          .click();
        await held.started;
        await eventually(async () => expect((await state(page)).busy).toBe("true"));
        // The dim fades in: measure once it has settled.
        await page.waitForTimeout(400);
        await page.keyboard.press("Escape");
        // Provisional text is held to 3:1, the floor for large text, not the 4.5:1 of the answer (its
        // muted text is 5.5:1 at best, so no dimming would be left). A count in the header already
        // falls short of 4.5:1 without any dimming: not this test's.
        const under = (await contrastProblems(page, "text")).filter(
          (p) => !p.startsWith('text span "6"') && Number(/is ([\d.]+):1/.exec(p)?.[1]) < 3,
        );
        expect(under).toEqual([]);
        await held.release();
      });

  /**
   * A browser context with the service worker enabled, and the answers to `reads` (how their
   * addresses start) cached in it: all that the test expects on screen while the server is held.
   */
  const withWorker = async (url: string, reads: string[]) => {
    // Service workers allowed, unlike `app.context()` which blocks them.
    const context = await app.browser.newContext({
      baseURL: app.server.url.href,
      viewport: { width: 1280, height: 800 },
      locale: "en-US",
    });
    const page = await context.newPage();
    await page.goto(url);
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await eventually(async () => {
      await poll(page);
      const cached = await page.evaluate(async () => {
        const caught = await Promise.all(
          (await caches.keys()).map(async (name) => (await caches.open(name)).keys()),
        );
        return caught.flat().map((request) => request.url.slice(location.origin.length));
      });
      expect(reads.filter((read) => !cached.some((at) => at.startsWith(read)))).toEqual([]);
    }, 15_000);
    return { context, page };
  };

  test("reopening the same address paints cached notes as stale, then replaces them", async () => {
    await seed("revisit", 3);
    const url = "/notes?q=%23revisit&layout=list";
    const { context, page } = await withWorker(url, ["/api/notes?q=%23revisit"]);
    try {
      await page.getByText("revisit 0").first().waitFor();

      // A note created while away will arrive once the held request is released.
      await app.api.create({ title: "revisit fresh", body: "x", tags: ["revisit"] });
      let release!: () => void;
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      await context.route(/\/api\/notes\?(?!.*parent=)/, async (route) => {
        if (route.request().method() === "GET") await held;
        await route.fallback().catch(() => {});
      });

      await page.goto(url);
      await page.getByText("revisit 0").first().waitFor();
      await eventually(async () => expect((await state(page)).dimmed).toBe(true));
      expect(await state(page)).toMatchObject({
        busy: "true",
        dimmed: true,
        bar: true,
        room: 0,
        pushed: 0,
      });
      expect(await page.locator("main [data-slot=pad-skeleton]").count()).toBe(0);

      release();
      await context.unroute(/\/api\/notes\?(?!.*parent=)/);
      await page.getByText("revisit fresh").first().waitFor();
      await eventually(async () =>
        expect(await state(page)).toMatchObject({ busy: "false", dimmed: false, bar: false }),
      );
    } finally {
      await context.close();
    }
  }, 30_000);

  test("reopening Home paints cached recent notes, Spaces and views before the server answers", async () => {
    await app.api.create({ title: "Home cached note", body: "x" });
    await app.api.create({ title: "Work space", body: "x", tags: ["kind:space"] });
    await app.api.saveView({ name: "Saved home view", query: "#revisit", layout: "list" });

    const { context, page } = await withWorker("/", [
      "/api/notes?limit=",
      "/api/spaces",
      "/api/views",
    ]);
    try {
      await page.getByText("Home cached note").first().waitFor();
      await page.getByText("Work space").first().waitFor();
      await page.getByText("Saved home view").first().waitFor();

      let release!: () => void;
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      await context.route("**/api/**", async (route) => {
        if (route.request().method() === "GET") await held;
        await route.fallback().catch(() => {});
      });

      await app.api.create({ title: "Home fresh note", body: "x" });
      await page.goto("/");
      await page.getByText("Home cached note").first().waitFor();
      await page.getByText("Work space").first().waitFor();
      await page.getByText("Saved home view").first().waitFor();
      await eventually(async () => expect((await state(page)).dimmed).toBe(true));
      expect(await page.locator("[data-slot=pad-spaces-grid]").getAttribute("aria-busy")).toBe(
        "true",
      );
      expect(await page.locator("main [data-slot=pad-skeleton]").count()).toBe(0);

      release();
      await context.unroute("**/api/**");
      await page.getByText("Home fresh note").first().waitFor();
      await eventually(async () =>
        expect(await state(page)).toMatchObject({ busy: "false", dimmed: false, bar: false }),
      );
      await eventually(async () =>
        expect(await page.locator("[data-slot=pad-spaces-grid]").getAttribute("aria-busy")).toBe(
          "false",
        ),
      );
    } finally {
      await context.close();
    }
  }, 30_000);

  test("reopening an empty list still waits for the server instead of claiming it is empty", async () => {
    const url = "/notes?q=%23emptyrevisit&layout=list";
    const { context, page } = await withWorker(url, ["/api/notes?q=%23emptyrevisit"]);
    try {
      await page.getByText("No matches.").waitFor();

      let release!: () => void;
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      await context.route(/\/api\/notes\?(?!.*parent=)/, async (route) => {
        if (route.request().method() === "GET") await held;
        await route.fallback().catch(() => {});
      });

      await page.goto(url);
      await page.locator("[data-slot=pad-skeleton]").first().waitFor();
      expect(await page.getByText("No matches.").count()).toBe(0);
      release();
      await context.unroute(/\/api\/notes\?(?!.*parent=)/);
      await page.getByText("No matches.").waitFor();
    } finally {
      await context.close();
    }
  }, 30_000);
});
