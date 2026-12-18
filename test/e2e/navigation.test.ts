// Browser Back and Forward navigation: stepping through pages, saved views, spaces,
// opening/closing notes, and following [[links]] while keeping URL and screen in sync without
// polluting history on live search typing or clobbering popped entries.
import { expect } from "bun:test";

import { describeE2E, eventually, rail, railViews, row, test, useApp } from "@test/e2e/support";
import type { Page } from "playwright-core";

/** The id of the note the address opens: its path (`/notes/<id>`), null on any other. */
const noteAt = (page: Page) => /^\/notes\/([^/]+)$/.exec(new URL(page.url()).pathname)?.[1] ?? null;

type HistoryEvent = { kind: "push" | "replace" | "pop"; href: string };

/** Instruments `history.pushState` / `replaceState` and `popstate` on a page before navigation. */
async function trackHistory(page: Page) {
  await page.addInitScript(() => {
    const log: HistoryEvent[] = [];
    const push = history.pushState.bind(history);
    const replace = history.replaceState.bind(history);
    history.pushState = (data, unused, url) => {
      push(data, unused, url);
      log.push({ kind: "push", href: `${location.pathname}${location.search}` });
    };
    history.replaceState = (data, unused, url) => {
      replace(data, unused, url);
      log.push({ kind: "replace", href: `${location.pathname}${location.search}` });
    };
    window.addEventListener("popstate", () => {
      log.push({ kind: "pop", href: `${location.pathname}${location.search}` });
    });
    (window as unknown as { padHistoryLog: HistoryEvent[] }).padHistoryLog = log;
  });
}

const historyLog = (page: Page) =>
  page.evaluate(() => [...(window as unknown as { padHistoryLog: HistoryEvent[] }).padHistoryLog]);

const clearHistoryLog = (page: Page) =>
  page.evaluate(() => {
    (window as unknown as { padHistoryLog: HistoryEvent[] }).padHistoryLog.length = 0;
  });

const pathAndSearch = (page: Page) => {
  const url = new URL(page.url());
  return `${url.pathname}${url.search}`;
};

describeE2E("browser Back and Forward navigation", () => {
  const app = useApp();

  test("steps cleanly Back and Forward across Home, saved views, notes, [[links]], close, and Settings", async () => {
    const noteB = await app.api.create({
      title: "Note B",
      body: "Body of Note B",
      tags: ["task"],
    });
    const noteA = await app.api.create({
      title: "Note A",
      body: "See [[Note B]] for details.",
      tags: ["task"],
    });
    await app.api.saveView({ name: "Tasks", query: "#task", layout: "board" });

    const ctx = await app.context(1280);
    const page = await ctx.newPage();
    await trackHistory(page);
    await page.goto("/");
    await page.getByRole("heading", { level: 1, name: "Home" }).waitFor();
    const homeHref = pathAndSearch(page);
    expect(homeHref).toBe("/");
    await clearHistoryLog(page);

    // Home -> Tasks saved view (board layout)
    await railViews(page).getByRole("link", { name: "Tasks" }).click();
    await page.getByRole("heading", { level: 1, name: "Tasks" }).waitFor();
    await page.locator("nav[aria-label=Notes][data-layout=board]").waitFor();
    const tasksHref = pathAndSearch(page);
    expect(new URL(page.url()).pathname).toBe("/notes");
    expect(new URL(page.url()).searchParams.get("view")).toBe("Tasks");
    expect(new URL(page.url()).searchParams.get("layout")).toBe("board");

    // Tasks -> Note A
    await page
      .getByRole("navigation", { name: "Notes" })
      .getByRole("button", { name: "Note A", exact: true })
      .click();
    await page.getByPlaceholder("Title").waitFor();
    await eventually(async () =>
      expect(await page.getByPlaceholder("Title").inputValue()).toBe("Note A"),
    );
    const noteAHref = pathAndSearch(page);
    expect(noteAt(page)).toBe(noteA.id);
    expect(new URL(page.url()).searchParams.get("view")).toBe("Tasks");

    // Note A -> Note B via [[Note B]] link
    await page.getByRole("button", { name: "Note B", exact: true }).click();
    await eventually(async () =>
      expect(await page.getByPlaceholder("Title").inputValue()).toBe("Note B"),
    );
    const noteBHref = pathAndSearch(page);
    expect(noteAt(page)).toBe(noteB.id);

    // Note B -> Back to list (pushes list entry)
    await page.getByRole("button", { name: "Back to list" }).click();
    await page.getByRole("heading", { level: 1, name: "Tasks" }).waitFor();
    await page.locator("nav[aria-label=Notes][data-layout=board]").waitFor();
    expect(pathAndSearch(page)).toBe(tasksHref);

    // Tasks -> Settings
    await rail(page).getByRole("link", { name: "Settings" }).click();
    await page.getByRole("heading", { level: 1, name: "Settings" }).waitFor();
    expect(pathAndSearch(page)).toBe("/settings");

    // Every forward navigation pushed exactly once with zero follow-up replaceState clobbers.
    const forwardEvents = await historyLog(page);
    expect(forwardEvents.filter((e) => e.kind === "replace")).toEqual([]);
    expect(forwardEvents.filter((e) => e.kind === "push").length).toBe(5);

    // Now walk ALL the way back and verify URL + rendered screen at every step, with zero clobbering.
    await clearHistoryLog(page);

    await page.goBack();
    await page.getByRole("heading", { level: 1, name: "Tasks" }).waitFor();
    await page.locator("nav[aria-label=Notes][data-layout=board]").waitFor();
    expect(pathAndSearch(page)).toBe(tasksHref);

    await page.goBack();
    await eventually(async () =>
      expect(await page.getByPlaceholder("Title").inputValue()).toBe("Note B"),
    );
    expect(pathAndSearch(page)).toBe(noteBHref);

    await page.goBack();
    await eventually(async () =>
      expect(await page.getByPlaceholder("Title").inputValue()).toBe("Note A"),
    );
    expect(pathAndSearch(page)).toBe(noteAHref);

    await page.goBack();
    await page.getByRole("heading", { level: 1, name: "Tasks" }).waitFor();
    await page.locator("nav[aria-label=Notes][data-layout=board]").waitFor();
    expect(pathAndSearch(page)).toBe(tasksHref);

    await page.goBack();
    await page.getByRole("heading", { level: 1, name: "Home" }).waitFor();
    expect(pathAndSearch(page)).toBe(homeHref);

    // Now walk Forward all the way back to Settings.
    await page.goForward();
    await page.getByRole("heading", { level: 1, name: "Tasks" }).waitFor();
    await page.locator("nav[aria-label=Notes][data-layout=board]").waitFor();
    expect(pathAndSearch(page)).toBe(tasksHref);

    await page.goForward();
    await eventually(async () =>
      expect(await page.getByPlaceholder("Title").inputValue()).toBe("Note A"),
    );
    expect(pathAndSearch(page)).toBe(noteAHref);

    await page.goForward();
    await eventually(async () =>
      expect(await page.getByPlaceholder("Title").inputValue()).toBe("Note B"),
    );
    expect(pathAndSearch(page)).toBe(noteBHref);

    await page.goForward();
    await page.getByRole("heading", { level: 1, name: "Tasks" }).waitFor();
    expect(pathAndSearch(page)).toBe(tasksHref);

    await page.goForward();
    await page.getByRole("heading", { level: 1, name: "Settings" }).waitFor();
    expect(pathAndSearch(page)).toBe("/settings");

    // No popstate step may trigger a follow-up pushState or replaceState.
    const events = await historyLog(page);
    expect(events.filter((e) => e.kind !== "pop")).toEqual([]);
    expect(events.length).toBe(10);
  }, 30_000);

  test("Space from Home pushes one step, and re-clicking current destinations creates no duplicate entries", async () => {
    const space = await app.api.create({
      title: "Project Alpha",
      body: "Overview of Project Alpha",
      tags: ["kind:space"],
    });
    const ctx = await app.context(1280);
    const page = await ctx.newPage();
    await trackHistory(page);
    await page.goto("/");
    await page.getByRole("heading", { level: 1, name: "Home" }).waitFor();

    // Clicking Home while already on Home creates no duplicate entry.
    await clearHistoryLog(page);
    await rail(page).getByRole("link", { name: "Home", exact: true }).click();
    expect(await historyLog(page)).toEqual([]);

    // Opening a Space card from Home pushes one step; Back returns directly to Home.
    await page
      .getByRole("region", { name: "Spaces" })
      .getByRole("link", { name: "Project Alpha" })
      .click();
    await eventually(async () =>
      expect(await page.getByPlaceholder("Title").inputValue()).toBe("Project Alpha"),
    );
    expect(noteAt(page)).toBe(space.id);
    expect((await historyLog(page)).filter((e) => e.kind === "push").length).toBe(1);

    await page.goBack();
    await page.getByRole("heading", { level: 1, name: "Home" }).waitFor();
    expect(pathAndSearch(page)).toBe("/");

    await page.goForward();
    await eventually(async () =>
      expect(await page.getByPlaceholder("Title").inputValue()).toBe("Project Alpha"),
    );

    // All notes -> Shared -> Trash, with duplicate clicks ignored.
    await railViews(page).getByRole("link", { name: "All notes" }).click();
    await page.getByRole("heading", { level: 1, name: "All notes" }).waitFor();
    await clearHistoryLog(page);
    await railViews(page).getByRole("link", { name: "All notes" }).click();
    expect(await historyLog(page)).toEqual([]);

    await rail(page).getByRole("link", { name: "Shared" }).click();
    await page.getByRole("heading", { level: 1, name: "Shared" }).waitFor();
    await rail(page).getByRole("link", { name: "Trash" }).click();
    await page.getByRole("heading", { level: 1, name: "Trash" }).waitFor();
    await clearHistoryLog(page);
    await rail(page).getByRole("link", { name: "Trash" }).click();
    expect(await historyLog(page)).toEqual([]);

    await page.goBack();
    await page.getByRole("heading", { level: 1, name: "Shared" }).waitFor();
    await page.goBack();
    await page.getByRole("heading", { level: 1, name: "All notes" }).waitFor();
    await page.goBack();
    await eventually(async () =>
      expect(await page.getByPlaceholder("Title").inputValue()).toBe("Project Alpha"),
    );
    await page.goBack();
    await page.getByRole("heading", { level: 1, name: "Home" }).waitFor();
  }, 30_000);

  test("Back and Forward restore a view in a Space, named by the address, and typing after it is kept", async () => {
    const space = await app.api.create({ title: "Launch", body: "", tags: ["kind:space"] });
    await app.api.create({ title: "In Launch", body: "", tags: ["todo"], parent_id: space.id });
    await app.api.create({ title: "Elsewhere", body: "", tags: ["todo"] });
    await app.api.saveView({ name: "Todos", query: "#todo", layout: "sections" });
    const ctx = await app.context(1280);
    const page = await ctx.newPage();
    await trackHistory(page);
    await page.goto(`/notes?view=Todos&layout=list&space=${space.id}`);
    await page.getByRole("heading", { level: 1, name: "Todos" }).waitFor();
    const shown = page.getByRole("navigation", { name: "Notes" });
    await shown.getByRole("button", { name: "In Launch", exact: true }).waitFor();
    expect(await shown.getByRole("button", { name: "Elsewhere", exact: true }).count()).toBe(0);
    const viewHref = pathAndSearch(page);
    expect(viewHref).toBe(`/notes?view=Todos&layout=list&space=${space.id}`);

    // Another page, then a search of its own: two steps on.
    await rail(page).getByRole("link", { name: "Settings" }).click();
    await page.getByRole("heading", { level: 1, name: "Settings" }).waitFor();
    await railViews(page).getByRole("link", { name: "All notes" }).click();
    await page.getByRole("heading", { level: 1, name: "All notes" }).waitFor();
    const search = rail(page).getByRole("combobox", { name: "Search" });
    await search.fill("elsewhere");
    await eventually(() => expect(new URL(page.url()).searchParams.get("q")).toBe("elsewhere"));

    await clearHistoryLog(page);
    await page.goBack();
    await page.goBack();
    await page.getByRole("heading", { level: 1, name: "Todos" }).waitFor();
    await shown.getByRole("button", { name: "In Launch", exact: true }).waitFor();
    expect(await search.inputValue()).toBe("#todo");
    expect(pathAndSearch(page)).toBe(viewHref);
    expect((await historyLog(page)).filter((e) => e.kind !== "pop")).toEqual([]);

    // The address still names the view, which must not put its search back over what is typed.
    await search.fill("launch");
    await eventually(() => expect(new URL(page.url()).searchParams.get("q")).toBe("launch"));
    expect(new URL(page.url()).searchParams.get("view")).toBeNull();
    expect(await search.inputValue()).toBe("launch");
  }, 30_000);

  test("live search typing updates URL in place without polluting history, and Back restores query and layout", async () => {
    const target = await app.api.create({
      title: "Alpha Beta Note",
      body: "matching body",
      tags: ["searchnav"],
    });
    const ctx = await app.context(1280);
    const page = await ctx.newPage();
    await trackHistory(page);
    await page.goto("/notes");
    await page.getByRole("heading", { level: 1, name: "All notes" }).waitFor();
    await eventually(() => expect(new URL(page.url()).searchParams.get("layout")).toBeTruthy());

    await clearHistoryLog(page);
    const search = rail(page).getByRole("combobox", { name: "Search" });
    await search.click();
    await page.keyboard.type("Alpha", { delay: 30 });
    await eventually(() => expect(new URL(page.url()).searchParams.get("q")).toBe("Alpha"));

    // Pause and type more so debounced replaceState runs more than once.
    await page.keyboard.type(" Beta", { delay: 30 });
    await eventually(() => expect(new URL(page.url()).searchParams.get("q")).toBe("Alpha Beta"));

    // Switch layout in place too.
    await page.getByRole("radio", { name: "Grid" }).click();
    await page.locator("nav[aria-label=Notes][data-layout=grid]").waitFor();
    await eventually(() => expect(new URL(page.url()).searchParams.get("layout")).toBe("grid"));

    // Zero pushState calls during typing and layout tweaks.
    const typingEvents = await historyLog(page);
    expect(typingEvents.filter((e) => e.kind === "push")).toEqual([]);
    expect(typingEvents.filter((e) => e.kind === "replace").length).toBeGreaterThanOrEqual(2);

    // Open the matching note (1 push), then go Back to restore search + grid layout.
    await page
      .getByRole("navigation", { name: "Notes" })
      .getByRole("button", { name: "Alpha Beta Note", exact: true })
      .click();
    await eventually(async () =>
      expect(await page.getByPlaceholder("Title").inputValue()).toBe("Alpha Beta Note"),
    );
    expect(noteAt(page)).toBe(target.id);

    await page.goBack();
    await page.locator("nav[aria-label=Notes][data-layout=grid]").waitFor();
    expect(await search.inputValue()).toBe("Alpha Beta");
    expect(new URL(page.url()).searchParams.get("q")).toBe("Alpha Beta");
    expect(new URL(page.url()).searchParams.get("layout")).toBe("grid");
    expect(noteAt(page)).toBeNull();

    // Typing in rail search while inside a note pushes once to leave the note, then replaces in place.
    await page.goForward();
    await eventually(async () =>
      expect(await page.getByPlaceholder("Title").inputValue()).toBe("Alpha Beta Note"),
    );
    await clearHistoryLog(page);
    await search.fill("");
    await search.click();
    await page.keyboard.type("Beta", { delay: 30 });
    await eventually(() => expect(new URL(page.url()).searchParams.get("q")).toBe("Beta"));
    expect((await historyLog(page)).filter((e) => e.kind === "push").length).toBe(1);
    await page.goBack();
    await eventually(async () =>
      expect(await page.getByPlaceholder("Title").inputValue()).toBe("Alpha Beta Note"),
    );
  }, 30_000);

  test("popstate flushes unsaved edits before leaving a note via Back", async () => {
    const note = await app.api.create({
      title: "Draft Note",
      body: "initial body",
      tags: [],
    });
    const page = await app.open(1280, "/notes");
    await row(page, "Draft Note").getByRole("button", { name: "Draft Note", exact: true }).click();
    await eventually(async () =>
      expect(await page.getByPlaceholder("Title").inputValue()).toBe("Draft Note"),
    );

    await page.getByRole("tab", { name: "Write" }).click();
    const body = page.getByRole("textbox", { name: /body/i });
    await body.fill("initial body + saved on back");
    // Immediately go back before the 600 ms autosave timer fires.
    await page.goBack();
    await page.getByRole("heading", { level: 1, name: "All notes" }).waitFor();

    await eventually(async () =>
      expect((await app.api.get(note.id)).body).toBe("initial body + saved on back"),
    );

    // Going forward reopens the note with the flushed edit intact.
    await page.goForward();
    await eventually(async () =>
      expect(await page.getByPlaceholder("Title").inputValue()).toBe("Draft Note"),
    );
    await page.getByRole("tab", { name: "Write" }).click();
    expect(await page.getByRole("textbox", { name: /body/i }).inputValue()).toBe(
      "initial body + saved on back",
    );
  }, 25_000);
});
