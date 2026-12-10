// A scratchpad in use for months: more notes than a page loads, a long tail of tags, more saved
// views than fit on a line. The list keeps the screen and every note, tag and view stays in reach.
import { beforeAll, expect, test } from "bun:test";

import { type Busy, seedBusy } from "@test/e2e/busy-seed";
import { openHistory, openPages, openRail } from "@test/e2e/steps";
import {
  describeE2E,
  eventually,
  headerProblems,
  railViews,
  useApp,
  violations,
} from "@test/e2e/support";
import type { Page } from "playwright-core";

/** The notes the list shows (each a row). */
const rows = (page: Page) =>
  page.getByRole("navigation", { name: "Notes" }).getByRole("listitem").count();

describeE2E("a busy scratchpad", () => {
  const app = useApp();
  // More than two pages of the list (50 each), under a tag of their own.
  const MANY = 120;
  let seeded: Promise<unknown> | null = null;
  const seedMany = () =>
    (seeded ??= (async () => {
      for (let i = 0; i < MANY; i++)
        await app.api.create({ title: `Scrolled ${i}`, tags: ["scroll"] });
    })());

  test("scrolling to the end of the list loads the next notes, without a click", async () => {
    await seedMany();
    const page = await app.open(1280, "/?q=%23scroll");
    await eventually(async () => expect(await rows(page)).toBe(50));
    // The notes' page body is what scrolls (#113), the list in it.
    const body = page.locator("[data-slot=pad-page-body]");
    await eventually(async () => {
      await body.evaluate((el) => el.scrollTo(0, el.scrollHeight));
      expect(await rows(page)).toBe(MANY);
    }, 10_000);
    // Everything is loaded: nothing more to offer.
    expect(await page.getByRole("button", { name: "Load more" }).count()).toBe(0);
  }, 30_000);

  test("a long tail of tags is found by typing, not unfolded as a wall of chips", async () => {
    for (let i = 0; i < 30; i++)
      // Fewer notes for each later tag, so the API ranks them tag-0 first.
      await app.api.create({
        title: `Tagged ${i}`,
        tags: [`tail-${i}`, ...(i < 10 ? ["tail-0"] : [])],
      });
    const page = await app.open(1280);
    const inline = page.getByRole("group", { name: "Tags", exact: true }).getByRole("button");
    expect(await inline.count()).toBeLessThanOrEqual(8);

    await page.getByRole("button", { name: /^All \d+ tags$/ }).click();
    await page.getByRole("searchbox", { name: "Find a tag" }).fill("#TAIL-2");
    const found = page.getByRole("group", { name: "All tags" }).getByRole("button");
    // tail-2, then tail-20 to tail-29.
    await eventually(async () => expect(await found.count()).toBe(11));
    // One under another, each in sight of the picker's list (scrolled to, not cut off beside it).
    const boxes = await found.evaluateAll((els) =>
      els.map((el) => {
        const { left, right } = el.getBoundingClientRect();
        const list = el.parentElement!.getBoundingClientRect();
        return { left: Math.round(left), inside: left >= list.left && right <= list.right };
      }),
    );
    expect(new Set(boxes.map((b) => b.left)).size).toBe(1);
    expect(boxes.every((b) => b.inside)).toBe(true);
    await found.filter({ hasText: "#tail-25" }).click();

    await eventually(async () =>
      expect(await page.getByRole("combobox", { name: "Search" }).inputValue()).toBe("#tail-25"),
    );
    // A selected tag stays in sight once the picker is closed.
    await page.keyboard.press("Escape");
    await page.getByRole("group", { name: "All tags" }).waitFor({ state: "hidden" });
    expect(await inline.filter({ hasText: "#tail-25" }).getAttribute("aria-pressed")).toBe("true");
  }, 30_000);

  // Since #113 the views are the rail's places, every one of them: the rail scrolls, so none is
  // behind a "+N views" chip any more.
  test("every saved view is a place in the rail, and the one in force is the current one", async () => {
    for (let i = 1; i <= 9; i++)
      await app.api.saveView({ name: `Busy view ${i}`, query: `#busy-${i}` });
    const page = await app.open(1280);
    const last = railViews(page).getByRole("link", { name: "Busy view 9", exact: true });
    await last.click();

    await eventually(async () =>
      expect(await page.getByRole("combobox", { name: "Search" }).inputValue()).toBe("#busy-9"),
    );
    expect(await last.getAttribute("aria-current")).toBe("page");
    expect(await railViews(page).getByRole("link").count()).toBeGreaterThanOrEqual(10);
  }, 30_000);

  for (const width of [320, 390])
    test(`at ${width} px the chips keep to a few lines and the tag picker fits`, async () => {
      await seedMany();
      const page = await app.open(width);
      const chips = await page
        .getByRole("group", { name: "Tags" })
        .evaluate((g) => g.getBoundingClientRect().height);
      // Two lines of 24 px chips and their gap, at most.
      expect(chips).toBeLessThanOrEqual(2 * 24 + 6);
      await page.getByRole("button", { name: /^All \d+ tags$/ }).click();
      await page.getByRole("searchbox", { name: "Find a tag" }).waitFor();
      expect(await violations(page)).toEqual([]);
    }, 30_000);
});

// Every screen of the shared busy workspace (busy-seed.ts) keeps a phone's rules and a header that
// holds. A screen not listed here is one that breaks today, with an issue of its own.
describeE2E("a busy workspace", () => {
  const app = useApp();
  let busy: Busy;
  beforeAll(async () => {
    busy = await seedBusy(app.call);
  }, 30_000);

  for (const width of [320, 390, 721, 1280])
    test(`at ${width} px: Home, the notes, the rail and History hold`, async () => {
      const page = await app.open(width, "/");
      const screens: Record<string, string[]> = {};
      const check = async (name: string) => {
        const problems = [...(await violations(page)), ...(await headerProblems(page))];
        if (problems.length > 0) screens[name] = problems;
      };

      await page.getByRole("region", { name: "Spaces" }).getByRole("link").nth(9).waitFor();
      await page.getByRole("region", { name: "Views" }).getByRole("link").nth(12).waitFor();
      await page.getByRole("region", { name: "Recent" }).getByRole("listitem").nth(9).waitFor();
      await check("home");

      const notes = page.getByRole("navigation", { name: "Notes" });
      for (const layout of ["list", "grid", "table", "pages"]) {
        await page.goto(`/notes?layout=${layout}`);
        await notes
          .getByRole(layout === "table" && width >= 721 ? "row" : "listitem")
          .nth(9)
          .waitFor();
        await check(layout);
      }
      for (const view of [busy.board, busy.swimlanes]) {
        await page.goto(`/notes?view=${encodeURIComponent(view)}`);
        await page.getByRole("heading", { level: 1, name: view }).waitFor();
        await notes.getByText("Fix the kitchen tap").waitFor();
        await check(view);
      }

      await page.goto("/notes");
      const rail = await openRail(page);
      await openPages(rail, busy.above);
      await rail.getByRole("link", { name: busy.deep.title, exact: true }).waitFor();
      await check("rail");

      await page.goto(`/notes?note=${busy.deep.id}`);
      await openHistory(page);
      await page.getByRole("figure", { name: "Changes to the text" }).waitFor();
      await check("history");

      expect(screens).toEqual({});
    }, 30_000);

  test("headerProblems names a title squeezed and controls that overlap or run off its side, and nothing else", async () => {
    const note = await app.api.create({ title: "A header to break" });
    const page = await app.open(1280, `/?note=${note.id}`);
    const title = page.getByPlaceholder("Title");
    await title.waitFor();
    expect(await headerProblems(page)).toEqual([]);

    const pin = page.getByRole("button", { name: "Pin", exact: true });
    await pin.evaluate((el) => (el.style.translate = "2rem 0"));
    expect(await headerProblems(page)).toEqual(['button "Pin" overlaps button "Share"']);
    // Out of reach, and nothing scrolls sideways to say so.
    await pin.evaluate((el) => (el.style.translate = "20rem 0"));
    expect(await violations(page)).toEqual([]);
    expect(await headerProblems(page)).toEqual(['button "Pin" runs past the header\'s side']);
    await pin.evaluate((el) => (el.style.translate = ""));

    await title.evaluate((el) => (el.style.maxWidth = "100px"));
    expect(await headerProblems(page)).toEqual(['input "Title" is squeezed to 100 px']);
    expect(await headerProblems(page, { minTitle: 90 })).toEqual([]);
  });
});
