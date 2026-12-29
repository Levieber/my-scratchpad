import { afterAll, afterEach, beforeAll, expect, setDefaultTimeout } from "bun:test";

import { contrastProblems } from "@test/e2e/a11y";
import { openBrowser } from "@test/e2e/browser";
import { describeE2E, headerProblems, test, useApp, violations, watch } from "@test/e2e/support";
import { type TestServer, testServer } from "@test/support";
import type { Browser, BrowserContext } from "playwright-core";

describeE2E("dev workbench in development", () => {
  let server: TestServer;
  let browser: Browser;
  const contexts: BrowserContext[] = [];
  setDefaultTimeout(25_000);

  beforeAll(async () => {
    // Development mode: Bun bundles the PWA with NODE_ENV !== "production" and serves `/_dev/*`.
    server = await testServer({ development: true });
    browser = await openBrowser();
    watch(browser);
  }, 30_000);

  afterEach(async () => {
    await Promise.all(contexts.splice(0).map((c) => c.close().catch(() => {})));
  });

  afterAll(async () => {
    await Promise.all(contexts.splice(0).map((c) => c.close().catch(() => {})));
    await browser?.close();
    await server?.stop();
  });

  const open = async (width: number, path: string, dark = false) => {
    const context = await browser.newContext({
      locale: "en-US",
      baseURL: server.url.href,
      viewport: { width, height: 800 },
      colorScheme: dark ? "dark" : "light",
      serviceWorkers: "block",
    });
    context.setDefaultTimeout(10_000);
    contexts.push(context);
    const page = await context.newPage();
    await page.goto(path);
    return page;
  };

  test("a sketch opens in the state its address names", async () => {
    const page = await open(1280, "/_dev/prototypes/starter?bare=1&state=empty");
    await page.getByText("Nothing here yet.").waitFor();
  });

  test("a label cut to one line keeps the whole height of its letters", async () => {
    const page = await open(1280, "/_dev/components");
    await page.getByRole("heading", { level: 1, name: "Components" }).waitFor();
    const labels = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>("button .truncate")].map((el) => ({
        slot: el.closest<HTMLElement>("[data-slot]")?.dataset["slot"],
        text: el.textContent,
        cut: el.scrollHeight - el.clientHeight,
      })),
    );
    expect(labels.length).toBeGreaterThan(10);
    expect(labels.filter((label) => label.cut > 0)).toEqual([]);
  });

  test("no two buttons have the same name, so that each can be told from the others", async () => {
    const page = await open(1280, "/_dev/components");
    await page.getByRole("heading", { level: 1, name: "Components" }).waitFor();
    const tree = await page.getByRole("main").ariaSnapshot();
    const names = [...tree.matchAll(/- button "((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]!);
    expect(names.length).toBeGreaterThan(30);
    expect(names.filter((name, i) => names.indexOf(name) !== i)).toEqual([]);
  });

  test("what waits and what went wrong can be seen, the screens that fill the window too", async () => {
    const page = await open(390, "/_dev/components");
    const busy = page.locator('[data-slot="pad-busy"]');
    await busy.waitFor();
    expect(await busy.getAttribute("aria-busy")).toBe("true");
    await page.getByRole("button", { name: "Answer" }).click();
    expect(await busy.getAttribute("aria-busy")).toBe("false");

    const notice = page.locator('[data-slot="pad-uncaught-notice"]');
    await page.getByRole("button", { name: "Show the notice" }).click();
    await notice.waitFor();
    await page.getByRole("button", { name: "Hide the notice" }).click();
    await notice.waitFor({ state: "detached" });

    await page.getByRole("link", { name: "CrashScreen" }).click();
    await page.locator('[data-slot="pad-crash"]').waitFor();
    expect(await violations(page)).toEqual([]);
    await page.getByRole("button", { name: "Reload" }).click();
    await page.getByRole("heading", { level: 1, name: "Components" }).waitFor();
    await page.getByRole("link", { name: "NotFoundScreen" }).click();
    await page.locator('[data-slot="pad-not-found"]').waitFor();
    expect(await violations(page)).toEqual([]);
  });

  test("a badge's text sits the same inside a button as outside one", async () => {
    const page = await open(1280, "/_dev/components");
    await page.getByRole("heading", { level: 1, name: "Components" }).waitFor();
    // Drawn from the page's own badge and button; compared as painted, since the shift is a
    // rounding the boxes don't show.
    await page.evaluate(() => {
      const button = document.querySelector("button[data-slot=pad-button]")!;
      const badge = document.querySelector("[data-slot=pad-meta-badge]")!;
      for (const [id, holder] of [
        ["outside", document.createElement("div")],
        ["inside", document.createElement("button")],
      ] as const) {
        const copy = badge.cloneNode() as HTMLElement;
        copy.innerHTML = '<span class="min-w-0 truncate">gypHxg</span>';
        copy.id = id;
        copy.style.cssText = "background: white; color: black; flex: none";
        if (id === "inside") holder.className = button.className;
        const top = id === "inside" ? 0 : 40;
        holder.style.cssText = `all: revert-layer; position: fixed; top: ${top}px; left: 0; width: 120px; height: 32px; padding: 0; border: 0; display: flex; align-items: center; justify-content: center; background: white; z-index: 999`;
        holder.append(copy);
        document.body.append(holder);
      }
    });
    /** The first and last rows of the badge its letters are painted on. */
    const inked = async (id: string) => {
      const png = (await page.locator(id).screenshot()).toString("base64");
      return page.evaluate(async (data) => {
        const image = new Image();
        image.src = `data:image/png;base64,${data}`;
        await image.decode();
        const { width, height } = image;
        const canvas = new OffscreenCanvas(width, height).getContext("2d")!;
        canvas.drawImage(image, 0, 0);
        const { data: pixels } = canvas.getImageData(0, 0, width, height);
        const rows = [...Array(height).keys()].filter((y) =>
          Array.from({ length: width }, (_, x) => pixels[(y * width + x) * 4]!).some(
            (v) => v < 140,
          ),
        );
        return [rows[0], rows.at(-1)];
      }, png);
    };
    const outside = await inked("#outside");
    expect(outside[0]).toBeNumber();
    expect(await inked("#inside")).toEqual(outside);
    const cut = await page
      .locator("#outside .truncate")
      .evaluate((el) => el.scrollHeight - el.clientHeight);
    expect(cut).toBe(0);
  });

  test("/_dev redirects to /_dev/components, toggles theme, and navigates to /_dev/prototypes", async () => {
    const page = await open(1280, "/_dev");
    await page.getByRole("heading", { level: 1, name: "Components" }).waitFor();
    expect(new URL(page.url()).pathname).toBe("/_dev/components");

    // Theme toggle switches html[data-theme] cleanly between dark and light.
    const rail = page.getByRole("complementary", { name: "Workspace" });
    await rail.getByRole("radio", { name: "Dark" }).click();
    expect(await page.evaluate(() => document.documentElement.dataset["theme"])).toBe("dark");
    await rail.getByRole("radio", { name: "Light" }).click();
    expect(await page.evaluate(() => document.documentElement.dataset["theme"])).toBe("light");

    // Interactive overlays open and close cleanly.
    await page.getByRole("button", { name: "Open dialog" }).click();
    await page.getByRole("dialog", { name: "Sample dialog" }).waitFor();
    await page.keyboard.press("Escape");
    await page.getByRole("dialog", { name: "Sample dialog" }).waitFor({ state: "hidden" });

    // Localized Monday-first calendar renders Montag as the first column header.
    await page.getByRole("button", { name: /^German calendar:/ }).click();
    const deCal = page.getByRole("dialog", { name: "German calendar, calendar" });
    await deCal.waitFor();
    expect(await deCal.getByRole("columnheader").first().getAttribute("aria-label")).toBe("Montag");
    await page.keyboard.press("Escape");
    await deCal.waitFor({ state: "detached" });

    // MultiSelect opens, toggles an option, and stays open.
    await page.getByRole("button", { name: /^Tags field:/ }).click();
    const multi = page.getByRole("dialog", { name: "Pick sample tags" });
    await multi.waitFor();
    await multi.getByRole("button", { name: /#archive/ }).click();
    expect(await multi.isVisible()).toBe(true);
    await page.keyboard.press("Escape");
    await multi.waitFor({ state: "detached" });

    // CaretList showcases structured options, scrolling, empty state, and footer action. Escape
    // closes it before each click: open, it can lie over the card's buttons, and a click made while
    // it follows a scroll can press the button and release on the list, which clicks neither.
    await page.getByRole("button", { name: "Show caret list" }).click();
    const caretList = page.getByRole("listbox", { name: "Sample link suggestions" });
    await caretList.waitFor();
    expect(await caretList.getByRole("option").count()).toBe(12);
    expect(await page.locator('[data-slot="pad-caret-list"]').count()).toBe(1);
    expect(await page.locator('[data-slot="pad-caret-option-secondary"]').count()).toBe(12);
    expect(await page.locator('[data-slot="pad-caret-footer-action"]').count()).toBe(1);
    expect(await page.getByRole("button", { name: "Browse all…" }).isVisible()).toBe(true);
    await page.keyboard.press("Escape");
    await caretList.waitFor({ state: "detached" });
    await page.getByRole("button", { name: "Show empty state" }).click();
    await caretList.waitFor();
    expect(await page.locator('[data-slot="pad-caret-empty"]').count()).toBe(1);
    expect(await caretList.textContent()).toContain("No matching notes");
    await page.keyboard.press("Escape");
    await caretList.waitFor({ state: "detached" });

    // Navigation between /_dev/components and /_dev/prototypes and a prototype screen.
    await rail.getByRole("link", { name: "Prototypes" }).click();
    await page.getByRole("heading", { level: 1, name: "Prototypes" }).waitFor();
    expect(new URL(page.url()).pathname).toBe("/_dev/prototypes");

    await page
      .getByRole("main")
      .getByRole("link", { name: /Starter/ })
      .click();
    await page.getByRole("heading", { level: 1, name: "Project brief" }).waitFor();
    expect(new URL(page.url()).pathname).toBe("/_dev/prototypes/starter");
  });

  test("components and starter prototype hold layout rules from 320 px to 2560 px, light and dark", async () => {
    for (const width of [320, 390, 1280, 2560]) {
      const page = await open(width, "/_dev/components");
      await page.getByRole("heading", { level: 1, name: "Components" }).waitFor();
      expect([width, await violations(page)]).toEqual([width, []]);
      expect([width, await headerProblems(page)]).toEqual([width, []]);
    }

    for (const dark of [false, true]) {
      const page = await open(390, "/_dev/prototypes/starter?bare=1", dark);
      await page.getByRole("heading", { level: 1, name: "Project brief" }).waitFor();
      expect(await page.getByRole("complementary", { name: "Workspace" }).count()).toBe(0);
      expect([dark, await violations(page)]).toEqual([dark, []]);
      expect([dark, await headerProblems(page)]).toEqual([dark, []]);
    }
  });

  for (const dark of [false, true])
    test(`a refused control keeps a focus ring that shows, ${dark ? "dark" : "light"}`, async () => {
      const page = await open(1280, "/_dev/components", dark);
      await page.locator("[aria-invalid=true]").first().waitFor();
      // The sweep measures what Tab reaches: here, the refused controls alone.
      await page.evaluate(() => {
        for (const el of document.querySelectorAll<HTMLElement>("*"))
          if (el.getAttribute("aria-invalid") !== "true" && el.tabIndex >= 0) el.tabIndex = -1;
      });
      // Keyboard focus, as a key would give it.
      await page.keyboard.press("Shift");
      expect(await contrastProblems(page, "rings")).toEqual([]);
    });
});

describeE2E("dev workbench excluded in production", () => {
  const app = useApp();

  test("/_dev routes return 404 against the production prebuilt bundle", async () => {
    const context = await app.context(1280);
    const page = await context.newPage();
    for (const path of [
      "/_dev",
      "/_dev/components",
      "/_dev/prototypes",
      "/_dev/prototypes/starter",
    ]) {
      const res = await page.goto(path);
      expect([path, res?.status()]).toEqual([path, 404]);
    }
  });
});
