// Before the server's first answer a screen says it is loading, never that there is nothing: not
// that a search finds no notes, a saved view is missing, or a count is zero.
import { expect } from "bun:test";

import { openRail, rail } from "@test/e2e/steps";
import { describeE2E, eventually, saveView, test, useApp } from "@test/e2e/support";
import type { BrowserContext, Page, Route } from "playwright-core";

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
      expect(await claims(page)).toEqual([]);
      release();
      await notes(page).getByText(message).first().waitFor();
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
    const views = rail(page).getByRole("group", { name: "Views" });
    await loadingIn(page, views).waitFor();
    expect(await claims(page)).toEqual([]);
    release();
    await eventually(async () =>
      expect(await views.getByRole("button", { name: "Views" }).innerText()).toContain("0"),
    );
  });

  test("a view saved before the views are read is not taken for all of them", async () => {
    const { page } = await held("/notes?q=early", /\/api\/views/);
    const views = rail(page).getByRole("group", { name: "Views" });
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
  const screen = (page: Page) => page.getByRole("form", { name: "Sign in to Scratchpad" });
  const signIn = async (page: Page) => {
    await screen(page).getByLabel("Access token").fill(TOKEN);
    await screen(page).getByRole("button", { name: "Sign in" }).click();
    await screen(page).waitFor({ state: "detached" });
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
      await signIn(page);
      await loadingIn(page).waitFor();
      expect(await claims(page)).toEqual([]);
      release();
    });

  test("a revoked session's reads never say there is nothing before the sign-in screen", async () => {
    const context = await app.context();
    await watchClaims(context);
    const page = await context.newPage();
    await page.goto("/");
    await signIn(page);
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
    await screen(page).waitFor();
    expect(await claims(page)).toEqual([]);
  });
});
