// A missing page, a missing note or a crash tells the person what happened and offers a way on:
// never a blank screen, raw JSON, or a toast that passes before it is read.
import { expect } from "bun:test";

import { signIn, signInScreen } from "@test/e2e/steps";
import { describeE2E, eventually, poll, test, useApp } from "@test/e2e/support";
import { TEST_OWNER } from "@test/support";
import type { BrowserContext, Page, Route } from "playwright-core";

const TOKEN = "correct-horse-battery-staple";

/** The reads of notes and what the list shows. */
const READS = /\/api\/(?!(session|health)\b)/;

const crash = (page: Page) => page.locator("[data-slot=pad-crash]");
const uncaught = (page: Page) => page.locator("[data-slot=pad-uncaught-notice]");
const notFound = (page: Page) => page.locator("[data-slot=pad-not-found]");
const missing = (page: Page) => page.locator("[data-slot=pad-missing-note]");

/** Every request to the API from here on, the ones anyone may make included. */
const asked = (from: Page) => {
  const paths: string[] = [];
  from.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (pathname.startsWith("/api/")) paths.push(pathname);
  });
  return paths;
};

/** Makes the chunk holding the table's code fail to download, until the returned function is called. */
async function blockTable(context: BrowserContext) {
  const handler = async (route: Route) => {
    const res = await route.fetch();
    if ((await res.text()).includes('"pad-table"')) await route.abort();
    else await route.fulfill({ response: res });
  };
  await context.route(/\/chunk-[\w-]+\.js$/, handler);
  return () => context.unroute(/\/chunk-[\w-]+\.js$/, handler);
}

describeE2E("fallbacks", () => {
  const app = useApp();

  test("the table's code failing to download says so, and a reload brings it", async () => {
    await app.api.create({ title: "Kept", body: "x" });
    const context = await app.context();
    const allow = await blockTable(context);
    const page = await context.newPage();
    await page.goto("/notes?layout=table");
    await crash(page).waitFor();
    expect(await crash(page).getByRole("button", { name: "Reload" }).count()).toBe(1);
    expect((await page.locator("body").innerText()).trim()).not.toBe("");
    await allow();
    await crash(page).getByRole("button", { name: "Reload" }).click();
    await page.locator("[data-slot=pad-table]").waitFor();
    expect(await crash(page).count()).toBe(0);
  });

  test("a read answering in a shape nobody expected says so, never a blank page", async () => {
    await app.api.create({ title: "Shape", body: "x" });
    const context = await app.context();
    await context.route(READS, (route) =>
      route.request().method() === "GET" ? route.fulfill({ json: {} }) : route.fallback(),
    );
    const page = await context.newPage();
    await page.goto("/notes");
    await crash(page).waitFor();
    expect((await page.locator("body").innerText()).trim()).not.toBe("");
  });

  test("a crash keeps what was typed and not yet sent", async () => {
    const note = await app.api.create({ title: "Unsynced", body: "start" });
    const context = await app.context();
    const page = await context.newPage();
    // Nothing reaches the server, so only the outbox can keep the text.
    await context.route("**/api/notes/**", (route) =>
      route.request().method() === "GET" ? route.fallback() : route.abort(),
    );
    await page.goto(`/notes?note=${note.id}`);
    await page.getByRole("tab", { name: "Write" }).click();
    const editor = page.getByPlaceholder("Write anything. Markdown welcome.");
    await editor.waitFor();
    await editor.click();
    await editor.press("End");
    await editor.pressSequentially(" typed-before-crash");
    const odd = (route: Route) =>
      route.request().method() === "GET" && !route.request().url().endsWith(note.id)
        ? route.fulfill({ json: {} })
        : route.fallback();
    await context.route(READS, odd);
    await poll(page);
    await crash(page).waitFor({ timeout: 15_000 });
    await context.unroute(READS, odd);
    await crash(page).getByRole("button", { name: "Reload" }).click();
    await page.getByRole("tab", { name: "Write" }).click();
    await eventually(async () =>
      expect(
        await page.getByPlaceholder("Write anything. Markdown welcome.").inputValue(),
      ).toContain("typed-before-crash"),
    );
  }, 30_000);

  test("an uncaught error or rejection notifies once, however often it repeats", async () => {
    const page = await app.open();
    await page.evaluate(() => {
      for (let i = 0; i < 3; i++) {
        setTimeout(() => {
          throw new Error("outside rendering");
        });
        void Promise.reject(new Error("never caught"));
      }
    });
    await uncaught(page).first().waitFor();
    await page.waitForTimeout(500);
    expect(await uncaught(page).count()).toBe(1);
    expect(await page.getByRole("navigation", { name: "Notes" }).count()).toBe(1);
  });

  test("an unknown address shows a page of the app, with a way Home", async () => {
    const page = await (await app.context()).newPage();
    await page.goto("/nope");
    await notFound(page).waitFor();
    expect(await page.locator("body").innerText()).not.toContain('"error"');
    // Opened straight, there is no page of the app to go back to.
    expect(await notFound(page).getByRole("button", { name: "Go back" }).count()).toBe(0);
    await notFound(page).getByRole("link", { name: "Home" }).click();
    await page.getByRole("heading", { name: "Home" }).waitFor();
    expect(new URL(page.url()).pathname).toBe("/");
  });

  test("an unknown address reached from a page of the app offers Back", async () => {
    const page = await app.open(1280, "/notes");
    await page.evaluate(() => location.assign("/nope/deeper"));
    await notFound(page).waitFor();
    await notFound(page).getByRole("button", { name: "Go back" }).click();
    await page.getByRole("navigation", { name: "Notes" }).waitFor();
    expect(new URL(page.url()).pathname).toBe("/notes");
  });

  test("unknown paths under /api still answer the JSON notFound", async () => {
    const page = await app.open();
    const res = await page.evaluate(async () => {
      const r = await fetch("/api/nope", { headers: { accept: "text/html" } });
      return { status: r.status, body: (await r.json()) as { error: string } };
    });
    expect(res.status).toBe(404);
    expect(res.body.error).toBe("notFound");
  });

  test("a note that doesn't exist is said so until dismissed", async () => {
    const page = await app.open(1280, "/notes?note=no-such-note");
    await missing(page).waitFor();
    expect(await page.locator("[data-sonner-toast]").count()).toBe(0);
    // Past any toast's life.
    await page.waitForTimeout(6_000);
    expect(await missing(page).count()).toBe(1);
    expect(await missing(page).getByRole("button", { name: "Retry" }).count()).toBe(0);
    await missing(page).getByRole("button", { name: "Dismiss" }).click();
    expect(await missing(page).count()).toBe(0);
  }, 30_000);

  test("moving on takes the missing note's message away", async () => {
    await app.api.create({ title: "Elsewhere", body: "x" });
    const page = await app.open(1280, "/notes?note=no-such-note");
    await missing(page).waitFor();
    await page.getByRole("link", { name: "Trash" }).click();
    await page.getByRole("heading", { name: "Trash" }).waitFor();
    await page.getByRole("link", { name: "All notes" }).first().click();
    await page.getByRole("navigation", { name: "Notes" }).waitFor();
    expect(await missing(page).count()).toBe(0);
  });
});

describeE2E("fallbacks, signed out", () => {
  const app = useApp({ token: TOKEN });

  test("the not-found page asks the server nothing, and Home leads to sign-in", async () => {
    const context = await app.context();
    const page = await context.newPage();
    const paths = asked(page);
    await page.goto("/nope");
    await notFound(page).waitFor();
    await page.waitForTimeout(6_000);
    expect(await signInScreen(page).count()).toBe(0);
    expect(paths).toEqual([]);
    await notFound(page).getByRole("link", { name: "Home" }).click();
    await signInScreen(page).waitFor();
  }, 30_000);

  test("a missing note is said only once signed in and the server says so", async () => {
    const context = await app.context();
    const page = await context.newPage();
    await page.goto("/notes?note=no-such-note");
    await signInScreen(page).waitFor();
    expect(await missing(page).count()).toBe(0);
    await signIn(page, TEST_OWNER.password);
    await missing(page).waitFor();
  });
});
