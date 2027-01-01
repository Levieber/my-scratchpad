// When the server can't answer a read, the screen says so where its content would be, once, with a
// Retry: never that it is empty, nor loading for good.
import { expect } from "bun:test";

import { failedNotice as notice, signIn, signInScreen } from "@test/e2e/steps";
import {
  describeE2E,
  eventually,
  failing,
  holdNext,
  LIST,
  settled,
  test,
  useApp,
} from "@test/e2e/support";
import { TEST_OWNER } from "@test/support";
import type { Locator, Page, Route } from "playwright-core";

import type { Note } from "@/shared/domain/domain";

const TOKEN = "correct-horse-battery-staple";

/** What only an answer may say, or a wait with no end. */
const CLAIMS = /No notes yet\.|No matches\.|No saved view is named|No spaces yet|Loading…/;

/** The words the screen has said of itself, apart from the notice's own. */
const claimed = (page: Page) =>
  page.evaluate((source) => {
    const main = document.querySelector("main");
    if (!main) return null;
    const clone = main.cloneNode(true) as HTMLElement;
    clone.querySelectorAll("[data-slot=pad-failed-notice]").forEach((n) => n.remove());
    return new RegExp(source).exec(clone.textContent ?? "")?.[0] ?? null;
  }, CLAIMS.source);

/** Marks the page once the notice is drawn: it may last one frame, and each that is drawn counts. */
const watchNotice = (page: Page) =>
  page.evaluate(() => {
    const shown = () => document.querySelector("[data-slot=pad-failed-notice]");
    new MutationObserver(() => {
      if (shown()) document.documentElement.dataset["sawNotice"] = "yes";
    }).observe(document.body, { childList: true, subtree: true });
  });

/**
 * Waits for `there`, or for it to go, with the page's clock moved past the app's own waits: between
 * tries, and between polls. Its context has the clock installed.
 */
async function sooner(page: Page, there: Locator, shown = true) {
  while ((await there.count()) > 0 !== shown) await page.clock.runFor(500);
}

describeE2E("failed reads", () => {
  const app = useApp();

  for (const [name, path] of [
    ["the list", "/notes"],
    ["the board", "/notes?layout=board"],
    ["the pages layout", "/notes?layout=pages"],
    ["Home", "/"],
    ["Trash", "/trash"],
    ["Docs", "/docs"],
    ["a documentation page", "/docs/views"],
    ["Shared", "/shared"],
    ["Agents", "/agents"],
  ] as const)
    test(`${name} says the load failed, once, and never that it is empty`, async () => {
      const context = await app.context();
      await context.clock.install();
      await failing(context);
      const page = await context.newPage();
      await page.goto(path);
      await sooner(page, notice(page));
      expect(await notice(page).count()).toBe(1);
      expect(await notice(page).getByRole("button", { name: "Retry" }).count()).toBe(1);
      expect(await claimed(page)).toBeNull();
      expect(await page.locator("[data-sonner-toast]").count()).toBe(0);
    });

  test("the notice stays across polls, and goes by itself when the server answers", async () => {
    const context = await app.context();
    await context.clock.install();
    const heal = await failing(context);
    const page = await context.newPage();
    await page.goto("/notes");
    await sooner(page, notice(page));
    // Past a poll, 5 s, and its tries: no flicker.
    await page.evaluate(() => {
      const shown = () => document.querySelector("[data-slot=pad-failed-notice]");
      new MutationObserver(() => {
        if (!shown()) document.documentElement.dataset["lostNotice"] = "yes";
      }).observe(document.body, { childList: true, subtree: true });
    });
    const polled = page.waitForRequest(LIST);
    for (let ms = 0; ms < 10_000; ms += 500) await page.clock.runFor(500);
    await polled;
    expect(await page.locator("html[data-lost-notice]").count()).toBe(0);
    await app.api.create({ title: "Back again", body: "x" });
    await heal();
    await sooner(page, page.getByText("Back again"));
    await sooner(page, notice(page), false);
  });

  test("Retry asks again, shows it is doing so, and brings the content", async () => {
    await app.api.create({ title: "After retry", body: "x" });
    const context = await app.context();
    await context.clock.install();
    const heal = await failing(context);
    const page = await context.newPage();
    await page.goto("/notes");
    await sooner(page, notice(page));
    // Focused before the server answers again, so a poll can't take the notice away first.
    await notice(page).getByRole("button", { name: "Retry" }).focus();
    await heal();
    await page.keyboard.press("Enter");
    await page.getByText("After retry").first().waitFor({ timeout: 15_000 });
    await eventually(async () => expect(await notice(page).count()).toBe(0));
  });

  test("a list still loading when a note is saved never says that the load failed", async () => {
    const page = await app.open(1280, "/settings");
    await watchNotice(page);
    const list = await holdNext(page);
    await page.getByRole("link", { name: /^All notes/ }).click();
    await list.started;
    await page.getByRole("button", { name: /^New/ }).first().click();
    await page.getByLabel("Title").fill("Saved meanwhile");
    await page.getByRole("button", { name: "Back to list" }).click();
    await page.getByRole("button", { name: "Saved meanwhile", exact: true }).waitFor();
    await eventually(async () =>
      expect((await app.call<Note[]>("GET", "/api/notes")).map((n) => n.title)).toContain(
        "Saved meanwhile",
      ),
    );
    await settled(page);
    expect(await page.locator("html[data-saw-notice]").count()).toBe(0);
    await list.release();
  });

  test("a list that gets no answer says so when its time is up, in the notice alone", async () => {
    const note = await app.api.create({ title: "Written meanwhile", body: "x" });
    const page = await (await app.context()).newPage();
    await page.clock.install();
    const asked = Promise.withResolvers<void>();
    await page.route(/\/api\/notes\?/, () => asked.resolve());
    await page.goto(`/notes/${note.id}`);
    await asked.promise;
    await page.getByLabel("Title").waitFor();
    expect(await notice(page).count()).toBe(0);
    await page.clock.runFor(16_000);
    await notice(page).waitFor();
    await settled(page);
    expect(await page.locator("[data-sonner-toast]").count()).toBe(0);
  });

  for (const [long, slept] of [
    ["for long", 10 * 60_000],
    ["little more than the wait", 16_000],
  ] as const)
    test(`a device that slept ${long} asks again, and never says that the load failed`, async () => {
      await app.api.create({ title: `Before it slept ${long}`, body: "x" });
      const page = await (await app.context()).newPage();
      await page.clock.install();
      await page.goto("/notes");
      await page.getByRole("button", { name: `Before it slept ${long}`, exact: true }).waitFor();
      await watchNotice(page);
      // A poll is under way when the lid closes, and its connection doesn't outlive the sleep.
      let awake = false;
      const asked = Promise.withResolvers<void>();
      const again = Promise.withResolvers<void>();
      await page.route(LIST, async (route) => {
        if (!awake) return asked.resolve();
        await route.fallback();
        again.resolve();
      });
      await page.clock.fastForward(6_000);
      await asked.promise;
      awake = true;
      await page.clock.fastForward(slept);
      await again.promise;
      await settled(page);
      expect(await page.locator("html[data-saw-notice]").count()).toBe(0);
    });

  test("a notice is announced to screen readers", async () => {
    const context = await app.context();
    await context.clock.install();
    await failing(context);
    const page = await context.newPage();
    await page.goto("/notes");
    const said = notice(page).getByRole("status");
    await sooner(page, said);
    await eventually(async () => expect(await said.innerText()).toContain("Couldn’t load this"));
  });

  for (const width of [320, 390, 1280])
    test(`the notice keeps its icon beside its words, with no sideways scroll, at ${width} px`, async () => {
      const context = await app.context(width);
      await context.clock.install();
      await failing(context);
      const page = await context.newPage();
      await page.goto("/notes");
      const card = notice(page);
      await sooner(page, card);
      await eventually(async () => expect(await card.getByRole("status").innerText()).not.toBe(""));
      const icon = await card.locator("svg").first().boundingBox();
      const title = await card.getByText("Couldn’t load this").boundingBox();
      expect(icon && title && Math.abs(icon.y - title.y) < 12).toBe(true);
      const retry = await card.getByRole("button", { name: "Retry" }).boundingBox();
      expect(retry && retry.width >= 24 && retry.height >= 24).toBe(true);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true);
    });

  test("the request's id stays on one line at 320 px, in the notice and in a toast that waits to be copied", async () => {
    const ID = "a7jsK2-HSf-QO28ixzqRJA";
    const note = await app.api.create({ title: "Reported", body: "x" });
    const context = await app.context(320);
    await context.clock.install();
    const page = await context.newPage();
    const fail = (url: string) =>
      context.route(url, (route) =>
        route.fulfill({
          status: 500,
          headers: { "x-request-id": ID },
          json: { error: "internal", message: "Internal error" },
        }),
      );
    /** The words of `within`, and whether they take a single line. */
    const lined = async () => {
      const within = page.getByText(ID).last();
      await sooner(page, within);
      return within.evaluate((el) => {
        const text = document.createRange();
        text.selectNodeContents(el);
        const boxes = [...text.getClientRects()];
        const height = text.getBoundingClientRect().height;
        return [el.textContent, height < 1.5 * Math.max(...boxes.map((box) => box.height))];
      });
    };

    await page.goto(`/?note=${note.id}`);
    await fail("**/api/pins/**");
    await page.getByRole("button", { name: "More actions" }).last().click();
    await page.getByRole("menuitem", { name: "Pin" }).click();
    expect(await lined()).toEqual([`${ID})`, true]);

    // Longer than a toast that goes by itself.
    await page.clock.runFor(5_000);
    const failure = page.locator("[data-sonner-toast]").filter({ hasText: "Internal error" });
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await failure.getByRole("button", { name: "Copy" }).click();
    await page.getByText("Request id copied").waitFor();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(ID);
    await eventually(async () => expect(await failure.count()).toBe(0));

    await fail("**/api/notes?**");
    await page.goto("/notes");
    await sooner(page, notice(page));
    expect(await lined()).toEqual([`${ID})`, true]);
  });

  test("a menu whose read failed says so in words, with no card of its own", async () => {
    const context = await app.context(1280);
    await context.clock.install();
    await failing(context, /\/api\/templates/);
    const page = await context.newPage();
    await page.goto("/notes");
    await page.getByRole("button", { name: "New from template" }).click();
    const menu = page.getByRole("menu");
    await sooner(page, menu.getByText("Couldn’t load this"));
    expect(await menu.locator("[data-slot=pad-failed-notice]").count()).toBe(0);
    expect(await menu.getByText("Loading…").count()).toBe(0);
  });

  test("a failed refresh keeps what is on screen and says it may be stale, until it answers", async () => {
    await app.api.create({ title: "Kept on screen", body: "x" });
    const context = await app.context();
    await context.clock.install();
    const page = await context.newPage();
    await page.goto("/notes");
    await page.getByText("Kept on screen").first().waitFor();
    const heal = await failing(context);
    await sooner(page, notice(page));
    expect(await notice(page).count()).toBe(1);
    expect(await page.getByText("Kept on screen").count()).toBeGreaterThan(0);
    expect(await page.locator("[data-sonner-toast]").count()).toBe(0);
    await heal();
    await sooner(page, notice(page), false);
    expect(await page.getByText("Kept on screen").count()).toBeGreaterThan(0);
  });

  for (const width of [390, 1280])
    test(`a note on the whole screen at ${width} px tells a failed refresh once, in Read and Write`, async () => {
      const note = await app.api.create({
        title: "Alone",
        body: '# Alone\n\nWords that stay.\n\n```pad-stat\nlabel = "Open"\nquery = "#open"\n```',
      });
      const context = await app.context(width);
      await context.clock.install();
      const page = await context.newPage();
      await page.goto(`/notes?note=${note.id}`);
      await page.getByText("Words that stay.").first().waitFor();
      const heal = await failing(context);
      await sooner(page, notice(page));
      expect(await notice(page).count()).toBe(1);
      expect(await page.getByText("Words that stay.").count()).toBeGreaterThan(0);
      await page.getByRole("tab", { name: "Write" }).click();
      expect(await notice(page).count()).toBe(1);
      await heal();
      await sooner(page, notice(page), false);
      expect(await page.getByRole("textbox").count()).toBeGreaterThan(0);
    });

  test("a server without a token warns on Devices instead of leaving devices out", async () => {
    const page = await app.open(1280, "/account/devices");
    const devices = page.getByRole("region", { name: "Signed-in devices" });
    await devices.getByText("Authentication disabled").waitFor();
    await devices.getByText(/without authentication enabled/).waitFor();
  });

  test("a proxy's page in place of an answer keeps the edit and says the server is unavailable", async () => {
    const note = await app.api.create({ title: "Behind a proxy", body: "before" });
    const context = await app.context(1280);
    const page = await context.newPage();
    await page.goto(`/notes/${note.id}`);
    await page.getByRole("tab", { name: "Write" }).click();
    const body = page.getByRole("textbox", { name: /body/i });
    const down = (route: Route) =>
      route.request().method() === "PATCH"
        ? route.fulfill({
            status: 502,
            contentType: "text/html",
            body: "<html><h1>Bad gateway</h1></html>",
          })
        : route.fallback();
    await context.route("**/api/notes/**", down);
    await body.fill("written while it was down");
    await page
      .getByRole("status")
      .filter({ hasText: "not saved: The server isn’t available right now." })
      .waitFor({ timeout: 15_000 });
    await context.unroute("**/api/notes/**", down);
    await page.reload();
    await eventually(
      async () => expect((await app.api.get(note.id)).body).toBe("written while it was down"),
      15_000,
    );
  });
});

describeE2E("failed reads with a token", () => {
  const app = useApp({ token: TOKEN });

  test("Signed-in devices say they failed instead of disappearing", async () => {
    const context = await app.context();
    await context.clock.install();
    const page = await context.newPage();
    await page.goto("/");
    await signIn(page, TEST_OWNER.password);
    await signInScreen(page).waitFor({ state: "detached" });
    await failing(context);
    await page.goto("/account/devices");
    const devices = page.getByRole("region", { name: "Signed-in devices" });
    await devices.waitFor({ timeout: 15_000 });
    await sooner(page, notice(page));
    expect(await notice(page).count()).toBe(1);
  });

  test("a revoked session shows the sign-in screen, never the failed notice", async () => {
    const context = await app.context();
    const page = await context.newPage();
    await page.goto("/");
    await signIn(page, TEST_OWNER.password);
    await signInScreen(page).waitFor({ state: "detached" });
    await context.route("**/api/notes*", (route) =>
      route.fulfill({ status: 401, json: { error: "unauthorized", message: "no" } }),
    );
    await page.reload();
    await signInScreen(page).waitFor({ timeout: 15_000 });
    expect(await notice(page).count()).toBe(0);
  });
});
