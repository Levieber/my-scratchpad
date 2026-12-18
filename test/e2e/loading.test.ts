// Before the server's first answer a screen says it is loading, never that there is nothing: not
// that a search finds no notes, a saved view is missing, or a count is zero.
import { expect } from "bun:test";

import { openRail, signIn, signInScreen } from "@test/e2e/steps";
import {
  describeE2E,
  openNote,
  eventually,
  railViews,
  saveView,
  test,
  useApp,
} from "@test/e2e/support";
import type { BrowserContext, Locator, Page, Route } from "playwright-core";

const TOKEN = "correct-horse-battery-staple";

/** What only an answer may say. */
const EMPTY_MESSAGES = /No notes yet\.|No matches\.|No saved view is named|No spaces yet/;

/** Keeps, from the first frame on, every claim of emptiness the page ever made. */
const watchClaims = (context: BrowserContext) =>
  context.addInitScript((messages) => {
    const found = new Set<string>();
    (window as unknown as { claims: Set<string> }).claims = found;
    new MutationObserver((changes) => {
      // A live region that arrives already filled is often not read out.
      for (const node of changes.flatMap((change) => [...change.addedNodes]))
        if (node instanceof Element)
          for (const region of [node, ...node.querySelectorAll("output")])
            if (region.matches("output") && region.textContent === "Loading…")
              found.add("a loading status that arrived filled");
      const said = new RegExp(messages).exec(document.body?.textContent ?? "");
      if (said) found.add(said[0]);
      for (const count of document.querySelectorAll("[data-slot=pad-rail-count]"))
        if (count.textContent === "0") found.add("a rail count of 0");
      for (const figure of document.querySelectorAll("[data-slot=pad-board] .tabular-nums"))
        if (figure.textContent?.startsWith("0")) found.add("a board count of 0");
    }).observe(document, { childList: true, subtree: true, characterData: true });
  }, EMPTY_MESSAGES.source);

const claims = (page: Page) =>
  page.evaluate(() => [...(window as unknown as { claims: Set<string> }).claims]);

/** Holds every GET matching `url` until `release`, after which they go through. */
async function hold(context: BrowserContext, url: string | RegExp = "**/api/**") {
  let release!: () => void;
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  await context.route(url, async (route: Route) => {
    if (route.request().method() === "GET") await released;
    await route.fallback().catch(() => {});
  });
  return release;
}

const loadingIn = (page: Page, within = page.locator("body")) =>
  within.getByRole("status").filter({ hasText: "Loading…" }).first();

/** The placeholder shapes standing in for content, inside `within`. */
const shapes = (within: Locator) => within.locator("[data-slot=pad-skeleton]").first();

const OFFLINE = "Some of this screen hasn’t been read on this device yet.";

/** The one warning a screen gives for everything on it that was never read. */
const warnings = (page: Page) => page.locator("[data-slot=pad-offline-notice]");

const notes = (page: Page) => page.getByRole("navigation", { name: "Notes" });

describeE2E("loading", () => {
  const app = useApp();

  /** A page whose API reads are held, watched from its first frame. */
  const held = async (path: string, url?: RegExp, width?: number) => {
    const context = await app.context(width);
    await watchClaims(context);
    const release = await hold(context, url);
    const page = await context.newPage();
    await page.goto(path);
    return { page, release };
  };

  // The workspace is empty: what each screen says once answered is that there is nothing.
  for (const [name, path, message] of [
    ["the list", "/notes", "No notes yet."],
    ["a search", "/notes?q=nothing", "No matches."],
    ["the grid", "/notes?layout=grid", "No notes yet."],
    ["the pages layout", "/notes?layout=pages", "No notes yet."],
    ["the sections layout", "/notes?layout=sections", "No notes yet."],
    ["the table", "/notes?layout=table", "No notes yet."],
    ["the board", "/notes?layout=board", "No notes yet."],
  ] as const)
    test(`${name} says it is loading, and only then that it is empty`, async () => {
      const { page, release } = await held(path);
      await loadingIn(page, notes(page)).waitFor();
      await shapes(notes(page)).waitFor();
      expect(await claims(page)).toEqual([]);
      release();
      await notes(page).getByText(message).first().waitFor();
      await eventually(async () => expect(await shapes(notes(page)).count()).toBe(0));
    });

  test("a board gives no zeros for a new search while the last one found nothing", async () => {
    const context = await app.context();
    const page = await context.newPage();
    await page.goto("/notes?q=nothing&layout=board");
    await notes(page).getByText("No matches.").waitFor();
    await hold(context);
    await page.getByRole("combobox", { name: /Search/ }).fill("other");
    await eventually(() => expect(new URL(page.url()).searchParams.get("q")).toBe("other"));
    // A search has its own layout: the board is chosen for this one too.
    await page
      .getByRole("radiogroup", { name: "Layout" })
      .getByRole("radio", { name: "Board" })
      .click();
    await page.locator("[data-slot=pad-board]").waitFor();
    await loadingIn(page, notes(page)).waitFor();
    expect(await page.locator("[data-slot=pad-board] .tabular-nums").count()).toBe(0);
  });

  test("Home's recent notes, Spaces and views say they are loading", async () => {
    const { page, release } = await held("/");
    for (const region of ["Recent", "Spaces", "Views"])
      await loadingIn(page, page.getByRole("region", { name: region })).waitFor();
    expect(await claims(page)).toEqual([]);
    release();
    await page.getByRole("region", { name: "Recent" }).getByText("No notes yet.").waitFor();
    await eventually(async () =>
      expect(await page.getByRole("status").filter({ hasText: "Loading…" }).count()).toBe(0),
    );
  });

  test("the rail's views say they are loading, with no count", async () => {
    const { page, release } = await held("/settings", undefined, 1280);
    await openRail(page);
    const views = railViews(page);
    await loadingIn(page, views).waitFor();
    expect(await claims(page)).toEqual([]);
    release();
    await eventually(async () =>
      expect(await views.getByRole("button", { name: "Views" }).innerText()).toContain("0"),
    );
  });

  test("a view saved before the views are read is not taken for all of them", async () => {
    const { page } = await held("/notes?q=early", /\/api\/views/);
    const views = railViews(page);
    await loadingIn(page, views).waitFor();
    const saved = page.waitForResponse((r) => r.request().method() === "POST");
    await saveView(page, "Early");
    await saved;
    // The dialog stays until the views are read again, hiding the rail from queries by role.
    const group = page.locator("fieldset[data-slot=pad-rail-group]").first();
    expect(await group.innerText()).toContain("Loading…");
    expect(await group.getByText("Early").count()).toBe(0);
  });

  test("a view in a note says it is loading, and only then that it names no view", async () => {
    const block = (line: string) => "```pad-view\n" + line + "\n```";
    const host = await app.api.create({
      title: "Loading host",
      body: `${block("view: Nobody's")}\n\n${block("query: #nothing")}`,
    });
    const { page, release } = await held(`/notes?note=${host.id}`, /\/api\/(views|notes\?)/);
    const named = page.getByRole("region", { name: "Embedded view: Nobody's" });
    const searched = page.getByRole("region", { name: "Embedded view: #nothing" });
    await loadingIn(page, named).waitFor();
    await loadingIn(page, searched).waitFor();
    // The rail's other counts were answered here, so their zeros are facts.
    expect((await claims(page)).filter((c) => c !== "a rail count of 0")).toEqual([]);
    release();
    await named.getByText("No saved view is named “Nobody's”.").waitFor();
    await searched.getByText("No matches.").waitFor();
  });

  for (const [name, path, region] of [
    ["Trash", "/trash", "Recently deleted"],
    ["Shared", "/shared", "Active links"],
    ["Agents", "/agents", null],
  ] as const)
    test(`${name} stands in for its list while loading`, async () => {
      const { page, release } = await held(path);
      const within = region ? page.getByRole("region", { name: region }) : page.locator("main");
      await loadingIn(page, within).waitFor();
      await shapes(within).waitFor();
      release();
      await eventually(async () => expect(await shapes(within).count()).toBe(0));
    });

  test("the properties picker never says there are none before they are read", async () => {
    const { page, release } = await held("/notes?layout=table", /\/api\/properties/, 1280);
    await page.getByRole("button", { name: "Properties", exact: true }).click();
    const picker = page.getByRole("dialog");
    await picker.getByText("Loading…").waitFor();
    expect(await picker.getByText("No options").count()).toBe(0);
    release();
    await picker.getByText("Loading…").waitFor({ state: "detached" });
  });

  test("a table's placeholders are rows inside its frame", async () => {
    const { page, release } = await held("/notes?layout=table", /\/api\/notes/, 1280);
    const frame = page.locator("[data-slot=pad-table]");
    await frame.locator("[data-slot=pad-skeleton][data-shape=table]").waitFor();
    release();
    await eventually(async () => expect(await shapes(frame).count()).toBe(0));
  });

  test("a disconnected device says a search it can't run is offline", async () => {
    const context = await app.context(1280);
    const page = await context.newPage();
    await page.goto("/notes", { waitUntil: "networkidle" });
    await context.setOffline(true);
    await page.getByRole("combobox", { name: /Search/ }).fill("zzz");
    await warnings(page).filter({ hasText: OFFLINE }).waitFor();
    expect(await notes(page).getByText("No matches.").count()).toBe(0);
    await context.setOffline(false);
  });

  test("the menu of templates says it is loading", async () => {
    const { page, release } = await held("/notes", /\/api\/templates/, 1280);
    await page.getByRole("button", { name: "New from template" }).click();
    await loadingIn(page, page.getByRole("menu")).waitFor();
    release();
  });

  for (const [name, path] of [
    ["the list", "/notes"],
    ["the board", "/notes?layout=board"],
    ["the pages layout", "/notes?layout=pages"],
    ["Home", "/"],
    ["Trash", "/trash"],
  ] as const)
    test(`${name} read offline says so, not that it is empty or loading`, async () => {
      const context = await app.context();
      await watchClaims(context);
      await context.route("**/api/**", (route) => route.abort());
      const page = await context.newPage();
      await page.goto(path);
      const main = page.locator("main");
      await warnings(page).filter({ hasText: OFFLINE }).waitFor();
      expect(await warnings(page).count()).toBe(1);
      // Where the content would be, held still: nothing is on its way.
      await shapes(main).waitFor();
      expect(await main.locator("[data-slot=pad-skeleton].animate-pulse").count()).toBe(0);
      expect(await claims(page)).toEqual([]);
      // Back online, the next poll brings the answer.
      await context.unroute("**/api/**");
      await eventually(async () => expect(await warnings(page).count()).toBe(0), 10_000);
    });

  test("a board gives no zeros for a new search while the last one had no column to show", async () => {
    await app.api.create({ title: "Loose alpha", body: "x" });
    const context = await app.context(1280);
    const page = await context.newPage();
    await page.goto("/notes?q=alpha&layout=board");
    const board = page.locator("[data-slot=pad-board]");
    await board.getByText("Loose alpha").waitFor();
    await hold(context);
    await page.getByRole("combobox", { name: /Search/ }).fill("other");
    await eventually(() => expect(new URL(page.url()).searchParams.get("q")).toBe("other"));
    await page
      .getByRole("radiogroup", { name: "Layout" })
      .getByRole("radio", { name: "Board" })
      .click();
    // Without the column for notes with no status, the last search's note is in none.
    await page.getByRole("button", { name: /^Columns/ }).click();
    const columns = page.getByRole("dialog");
    await columns.getByRole("checkbox", { name: /Show/ }).click();
    await columns.locator("button[type=submit]").click();
    await board.getByText("Loose alpha").waitFor({ state: "detached" });
    await loadingIn(page, notes(page)).waitFor();
    expect(await board.locator(".tabular-nums").count()).toBe(0);
  });

  test("a table showing only the pinned notes still says, in sight, that more are loading", async () => {
    const pinned = await app.api.create({ title: "Kept on top", body: "x" });
    const put = await fetch(new URL(`/api/pins/${pinned.id}`, app.server.url), { method: "PUT" });
    expect(put.status).toBe(204);
    const { page, release } = await held("/notes?layout=table", /\/api\/notes(\?|$)/, 1280);
    await notes(page).getByText("Kept on top").waitFor();
    const words = loadingIn(page, notes(page));
    await words.waitFor();
    // Words kept for a screen reader alone are a sliver; shown, they span the list.
    expect((await words.boundingBox())?.width).toBeGreaterThan(200);
    release();
  });

  test("an unread stat card leaves its label room on a phone, offline", async () => {
    await app.api.create({
      title: "Counted",
      body: ["```pad-stat", 'label = "Open questions"', 'query = "#question"', "```"].join("\n"),
    });
    const context = await app.context(360);
    const page = await context.newPage();
    await page.goto("/notes");
    await page.getByRole("button", { name: "Counted", exact: true }).waitFor();
    await context.route("**/api/**", (route) => route.abort());
    await openNote(page, "Counted");
    const card = page.locator("[data-slot=pad-stat]");
    await warnings(page).waitFor();
    await card.locator("[data-slot=pad-skeleton]").waitFor();
    const label = await card.getByText("Open questions").boundingBox();
    expect(label?.width).toBeGreaterThan(100);
  });

  test("an app's own code on its way is never called unread for being offline", async () => {
    await app.api.create({ title: "Coded", body: "x" });
    const page = await app.open();
    await notes(page).getByRole("button", { name: "Coded", exact: true }).waitFor();
    await hold(page.context(), /\.js$/);
    await page.context().route("**/api/**", (route) => route.abort());
    await page.getByText("offline", { exact: true }).waitFor({ timeout: 15_000 });
    await page
      .getByRole("radiogroup", { name: "Layout" })
      .getByRole("radio", { name: "Table" })
      .click();
    await loadingIn(page, notes(page)).waitFor();
    expect(await warnings(page).count()).toBe(0);
  });

  test("a table says it is loading while its code does", async () => {
    await app.api.create({ title: "Tabled", body: "x" });
    const page = await app.open();
    await notes(page).getByRole("button", { name: "Tabled", exact: true }).waitFor();
    // Only now, so that what is held is what the table alone needs.
    const release = await hold(page.context(), /\.js$/);
    await page
      .getByRole("radiogroup", { name: "Layout" })
      .getByRole("radio", { name: "Table" })
      .click();
    await loadingIn(page, notes(page)).waitFor();
    release();
    await notes(page).getByRole("table").waitFor();
  });
});

describeE2E("loading after signing in", () => {
  const app = useApp({ token: TOKEN });
  const signedIn = async (page: Page) => {
    await signIn(page, TOKEN);
    await signInScreen(page).waitFor({ state: "detached" });
  };

  for (const [name, path] of [
    ["Home", "/"],
    ["the board", "/notes?layout=board"],
  ] as const)
    test(`${name}, right after signing in, says it is loading`, async () => {
      const context = await app.context();
      await watchClaims(context);
      const release = await hold(context);
      const page = await context.newPage();
      await page.goto(path);
      await signedIn(page);
      await loadingIn(page).waitFor();
      expect(await claims(page)).toEqual([]);
      release();
    });

  test("signed-in devices are never missing while they load", async () => {
    const context = await app.context();
    const page = await context.newPage();
    await page.goto("/");
    await signedIn(page);
    const release = await hold(context, /\/api\/sessions/);
    await page.goto("/settings");
    const devices = page.getByRole("region", { name: "Signed-in devices" });
    await loadingIn(page, devices).waitFor();
    await shapes(devices).waitFor();
    release();
    await devices
      .getByRole("button", { name: /Sign out/ })
      .first()
      .waitFor();
  });

  test("signed-in devices that can't be read are left out, not loading for good", async () => {
    const context = await app.context();
    const page = await context.newPage();
    await page.goto("/");
    await signedIn(page);
    let refused = 0;
    await context.route(/\/api\/sessions/, (route) => {
      refused++;
      return route.fulfill({ status: 500, json: { error: "internal", message: "no" } });
    });
    await page.goto("/settings");
    const devices = page.getByRole("region", { name: "Signed-in devices" });
    await eventually(() => expect(refused).toBeGreaterThan(2), 15_000);
    await eventually(async () => expect(await devices.count()).toBe(0), 10_000);
  });

  test("signed-in devices stay on the screen when they can't be read offline", async () => {
    const context = await app.context();
    const page = await context.newPage();
    await page.goto("/");
    await signedIn(page);
    await context.route("**/api/**", (route) => route.abort());
    await page.goto("/settings");
    await warnings(page).waitFor();
    const devices = page.getByRole("region", { name: "Signed-in devices" });
    await devices.locator("[data-slot=pad-skeleton]").waitFor();
  });

  test("a revoked session's reads never say there is nothing before the sign-in screen", async () => {
    const context = await app.context();
    await watchClaims(context);
    const page = await context.newPage();
    await page.goto("/");
    await signedIn(page);
    // Every first read answered before the revoke, so the gate stays open until the reload's.
    const recent = page.getByRole("region", { name: "Recent" });
    await recent.getByText("No notes yet.").waitFor();
    await page.waitForLoadState("networkidle");
    for (const { id } of await app.call<{ id: string }[]>("GET", "/api/sessions"))
      await app.call("DELETE", `/api/sessions/${id}`);
    // The reload's reads wait for their 401; the watcher starts over with the page.
    const release = await hold(context);
    // Still marked signed in, so the reload mounts the app and not the sign-in screen.
    expect((await context.cookies()).map((c) => c.name)).toContain("pad_signed_in");
    await page.reload();
    await loadingIn(page, recent).waitFor();
    expect(await claims(page)).toEqual([]);
    release();
    await signInScreen(page).waitFor();
    expect(await claims(page)).toEqual([]);
  });
});
