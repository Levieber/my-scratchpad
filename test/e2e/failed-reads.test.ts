// When the server can't answer a read, the screen says so where its content would be, once, with a
// Retry: never that it is empty, nor loading for good.
import { expect } from "bun:test";

import { signIn, signInScreen } from "@test/e2e/steps";
import { describeE2E, eventually, test, useApp } from "@test/e2e/support";
import type { BrowserContext, Page } from "playwright-core";

const TOKEN = "correct-horse-battery-staple";

/** What only an answer may say, or a wait with no end. */
const CLAIMS = /No notes yet\.|No matches\.|No saved view is named|No spaces yet|Loading…/;

const notice = (page: Page) => page.locator("[data-slot=pad-failed-notice]");

/** Every read but the session's and the health's answers 500, until `heal`. */
async function failing(context: BrowserContext) {
  const handler = (route: import("playwright-core").Route) =>
    route.request().method() === "GET" && !/\/api\/(session|health)\b/.test(route.request().url())
      ? route.fulfill({ status: 500, json: { error: "internal", message: "boom" } })
      : route.fallback().catch(() => {});
  await context.route("**/api/**", handler);
  return () => context.unroute("**/api/**", handler);
}

/** The words the screen has said of itself, apart from the notice's own. */
const claimed = (page: Page) =>
  page.evaluate((source) => {
    const main = document.querySelector("main");
    if (!main) return null;
    const clone = main.cloneNode(true) as HTMLElement;
    clone.querySelectorAll("[data-slot=pad-failed-notice]").forEach((n) => n.remove());
    return new RegExp(source).exec(clone.textContent ?? "")?.[0] ?? null;
  }, CLAIMS.source);

describeE2E("failed reads", () => {
  const app = useApp();

  for (const [name, path] of [
    ["the list", "/notes"],
    ["the board", "/notes?layout=board"],
    ["the pages layout", "/notes?layout=pages"],
    ["Home", "/"],
    ["Trash", "/trash"],
    ["Shared", "/shared"],
    ["Agents", "/agents"],
  ] as const)
    test(`${name} says the load failed, once, and never that it is empty`, async () => {
      const context = await app.context();
      await failing(context);
      const page = await context.newPage();
      await page.goto(path);
      await notice(page).first().waitFor({ timeout: 15_000 });
      expect(await notice(page).count()).toBe(1);
      expect(await notice(page).getByRole("button", { name: "Retry" }).count()).toBe(1);
      expect(await claimed(page)).toBeNull();
      expect(await page.locator("[data-sonner-toast]").count()).toBe(0);
    });

  test("the notice stays across polls, and goes by itself when the server answers", async () => {
    const context = await app.context();
    const heal = await failing(context);
    const page = await context.newPage();
    await page.goto("/notes");
    await notice(page).waitFor({ timeout: 15_000 });
    // Past a poll, 5 s: no flicker.
    let gone = 0;
    const watch = setInterval(
      () =>
        void notice(page)
          .count()
          .then((n) => n === 0 && gone++),
      200,
    );
    await page.waitForTimeout(6_500);
    clearInterval(watch);
    expect(gone).toBe(0);
    await app.api.create({ title: "Back again", body: "x" });
    await heal();
    await page.getByText("Back again").first().waitFor({ timeout: 15_000 });
    await eventually(async () => expect(await notice(page).count()).toBe(0), 10_000);
  });

  test("Retry asks again, shows it is doing so, and brings the content", async () => {
    await app.api.create({ title: "After retry", body: "x" });
    const context = await app.context();
    const heal = await failing(context);
    const page = await context.newPage();
    await page.goto("/notes");
    await notice(page).waitFor({ timeout: 15_000 });
    await heal();
    const retry = notice(page).getByRole("button", { name: "Retry" });
    await retry.focus();
    await page.keyboard.press("Enter");
    await page.getByText("After retry").first().waitFor({ timeout: 15_000 });
    await eventually(async () => expect(await notice(page).count()).toBe(0));
  });

  test("a notice is announced to screen readers", async () => {
    const context = await app.context();
    await failing(context);
    const page = await context.newPage();
    await page.goto("/notes");
    const said = notice(page).getByRole("status");
    await said.waitFor({ timeout: 15_000 });
    await eventually(async () => expect(await said.innerText()).toContain("Couldn’t load this"));
  });

  test("a failed refresh keeps what is on screen", async () => {
    await app.api.create({ title: "Kept on screen", body: "x" });
    const context = await app.context();
    const page = await context.newPage();
    await page.goto("/notes");
    await page.getByText("Kept on screen").first().waitFor();
    await failing(context);
    await page.waitForTimeout(12_000);
    expect(await page.getByText("Kept on screen").count()).toBeGreaterThan(0);
    expect(await notice(page).count()).toBe(0);
    expect(await page.locator("[data-sonner-toast]").count()).toBe(0);
  }, 30_000);

  test("a server without a token warns in Settings instead of leaving devices out", async () => {
    const page = await app.open(1280, "/settings");
    const devices = page.getByRole("region", { name: "Signed-in devices" });
    await devices.getByText("No access token is set").waitFor();
    await devices.getByText(/PAD_TOKEN/).waitFor();
  });
});

describeE2E("failed reads with a token", () => {
  const app = useApp({ token: TOKEN });

  test("Signed-in devices say they failed instead of disappearing", async () => {
    const context = await app.context();
    const page = await context.newPage();
    await page.goto("/");
    await signIn(page, TOKEN);
    await signInScreen(page).waitFor({ state: "detached" });
    await failing(context);
    await page.goto("/settings");
    const devices = page.getByRole("region", { name: "Signed-in devices" });
    await devices.waitFor({ timeout: 15_000 });
    await notice(page).waitFor({ timeout: 15_000 });
    expect(await notice(page).count()).toBe(1);
  });

  test("a revoked session shows the sign-in screen, never the failed notice", async () => {
    const context = await app.context();
    const page = await context.newPage();
    await page.goto("/");
    await signIn(page, TOKEN);
    await signInScreen(page).waitFor({ state: "detached" });
    await context.route("**/api/notes*", (route) =>
      route.fulfill({ status: 401, json: { error: "unauthorized", message: "no" } }),
    );
    await page.reload();
    await signInScreen(page).waitFor({ timeout: 15_000 });
    expect(await notice(page).count()).toBe(0);
  });
});
