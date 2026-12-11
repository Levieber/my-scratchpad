// A scratchpad in use for months: more notes than a page loads, a long tail of tags, more saved
// views than fit on a line. The list keeps the screen and every note, tag and view stays in reach.
import { beforeAll, expect, test } from "bun:test";

import { type Busy, seedBusy } from "@test/e2e/busy-seed";
import { hiddenPages, openHistory, openPages, openRail } from "@test/e2e/steps";
import {
  describeE2E,
  eventually,
  headerProblems,
  pageHeader,
  railViews,
  settled,
  useApp,
  violations,
} from "@test/e2e/support";
import type { Locator, Page } from "playwright-core";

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

      const few = width >= 721 ? 8 : 4;
      for (const [name, links] of [
        ["Spaces", few],
        // All notes, then the saved views.
        ["Views", few + 1],
      ] as const)
        await page
          .getByRole("region", { name })
          .getByRole("link")
          .nth(links - 1)
          .waitFor();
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

  for (const width of [390, 1280]) {
    test(`at ${width} px: the rail's Views and Pages collapse from the keyboard, count what they hold, and stay as they were left`, async () => {
      const page = await app.open(width);
      let shown = await openRail(page);
      const group = (name: string) => shown.getByRole("group", { name, exact: true });
      const toggle = (name: string) => group(name).getByRole("button", { name, exact: true });
      const links = (name: string) => group(name).getByRole("link").count();

      for (const [name, count] of [
        ["Views", "12"],
        ["Pages", "10"],
      ] as const) {
        await group(name).getByRole("link").nth(9).waitFor();
        expect(await toggle(name).getAttribute("aria-expanded")).toBe("true");
        // The count is the heading's description, so its name stays as it moves.
        expect(await toggle(name).locator("[data-slot=pad-rail-count]").textContent()).toBe(count);
      }

      await toggle("Views").focus();
      await page.keyboard.press("Enter");
      await eventually(async () => expect(await links("Views")).toBe(0));
      expect(await toggle("Views").getAttribute("aria-expanded")).toBe("false");
      // Collapsed, it still says how many it holds, and keeps the focus.
      expect(await toggle("Views").textContent()).toContain("12");
      expect(await toggle("Views").evaluate((el) => el === document.activeElement)).toBe(true);
      expect(await links("Pages")).toBe(10);
      expect(await violations(page)).toEqual([]);

      await page.reload();
      shown = await openRail(page);
      await group("Pages").getByRole("link").nth(9).waitFor();
      expect(await toggle("Views").getAttribute("aria-expanded")).toBe("false");
      expect(await links("Views")).toBe(0);

      await toggle("Views").focus();
      await page.keyboard.press("Space");
      await eventually(async () => expect(await links("Views")).toBe(13));
      await toggle("Pages").click();
      await eventually(async () => expect(await links("Pages")).toBe(0));
    });

    test(`at ${width} px: in the rail only Views and Pages scroll, and nothing shifts as they start to`, async () => {
      const page = await app.open(width);
      const shown = await openRail(page);
      const group = (name: string) => shown.getByRole("group", { name, exact: true });
      const heading = group("Views").getByRole("button", { name: "Views", exact: true });
      const pages = group("Pages").getByRole("button", { name: "Pages", exact: true });
      const places = shown.locator("[data-slot=pad-rail-groups]");
      const overflows = () => places.evaluate((el) => el.scrollHeight - el.clientHeight);
      const fixed = [
        shown.getByRole("button", { name: "New" }),
        shown.getByRole("combobox", { name: "Search" }),
        shown.getByRole("link", { name: "Home", exact: true }),
        shown.getByRole("link", { name: "Shared", exact: true }),
        shown.getByRole("link", { name: "API", exact: true }),
        shown.getByRole("radiogroup", { name: "Theme" }),
      ];
      // Whole pixels: the drawer's slide can end a fraction of one short.
      const boxes = () =>
        Promise.all(
          fixed.map(async (l) => {
            const { x, y, width: w, height } = (await l.boundingBox())!;
            return { x: Math.round(x), y: Math.round(y), width: Math.round(w), height };
          }),
        );
      await group("Pages").getByRole("link").nth(9).waitFor();

      const before = await boxes();
      expect(await overflows()).toBeGreaterThan(0);
      const full = (await heading.boundingBox())!;
      const last = group("Pages").getByRole("link").last();
      await places.evaluate((el) => el.scrollTo(0, el.scrollHeight));
      await eventually(async () => expect(await last.isVisible()).toBe(true));
      const end = (await last.boundingBox())!;
      expect(end.y + end.height).toBeLessThanOrEqual(before[3]!.y);
      expect(await boxes()).toEqual(before);

      // Short enough not to scroll, the rows are where they were: no scrollbar pushed them.
      await places.evaluate((el) => el.scrollTo(0, 0));
      await heading.click();
      await pages.click();
      await eventually(async () => expect(await overflows()).toBe(0));
      const short = (await heading.boundingBox())!;
      expect([short.x, short.width]).toEqual([full.x, full.width]);
      expect(short.x + short.width).toBe(before[2]!.x + before[2]!.width);
      expect(await boxes()).toEqual(before);
      expect(await violations(page)).toEqual([]);
    });

    test(`at ${width} px: a busy page shows ten notes in the rail, its pages first, and the rest one link away`, async () => {
      const page = await app.open(width);
      // The rest is a list, whichever layout this device prefers.
      await page.evaluate(() => localStorage.setItem("pad-layout", "board"));
      await page.reload();
      let shown = await openRail(page);
      await openPages(shown, [busy.hub.title]);
      const names = () =>
        shown.locator("[data-slot=pad-rail-branch] [data-slot=pad-rail-item]").allTextContents();
      const pages = [
        "API style guide",
        "Architecture decisions",
        "Incident reviews",
        "On-call handbook",
        "Platform Infrastructure",
        "Release process",
        "Search and indexing",
        "Security reviews",
        "Testing strategy",
        "Web client performance",
      ];
      await eventually(async () => expect(await names()).toEqual(pages));
      expect(await violations(page)).toEqual([]);

      // It says how many it opens onto: what `in:` finds, at any depth.
      const { count } = await app.call<{ count: number }>(
        "GET",
        `/api/notes/count?q=in:${busy.hub.id}`,
      );
      const all = shown.getByRole("link", { name: `View all ${count} in ${busy.hub.title} →` });
      expect(await all.getAttribute("href")).toBe(`/notes?q=in%3A${busy.hub.id}&layout=list`);
      await all.click();
      await eventually(() => {
        const at = new URL(page.url());
        expect([at.pathname, at.searchParams.get("q"), at.searchParams.get("layout")]).toEqual([
          "/notes",
          `in:${busy.hub.id}`,
          "list",
        ]);
      });
      await page
        .getByRole("navigation", { name: "Notes" })
        .getByRole("button", { name: "Why the outbox is append-only", exact: true })
        .first()
        .waitFor();
      // Going somewhere closed the drawer.
      if (width === 390) await shown.waitFor({ state: "hidden" });

      // The note open now is kept, past the tenth as it sorts. (A phone's note has no drawer.)
      if (width < 721) return;
      const [open] = await app.call<{ id: string; title: string }[]>(
        "GET",
        "/api/notes?q=append-only",
      );
      await page.goto(`/notes?note=${open!.id}`);
      await page.getByPlaceholder("Title").waitFor();
      shown = await openRail(page);
      await openPages(shown, [busy.hub.title]);
      await eventually(async () =>
        expect(await names()).toEqual([...pages.slice(0, -1), open!.title]),
      );
      expect(
        await shown
          .getByRole("link", { name: open!.title, exact: true })
          .getAttribute("aria-current"),
      ).toBe("page");
    }, 30_000);

    test(`at ${width} px: a note six pages deep keeps its guides and its title readable in the rail`, async () => {
      const page = await app.open(width);
      const shown = await openRail(page);
      await openPages(shown, busy.above);
      const deep = shown.getByRole("link", { name: busy.deep.title, exact: true });
      await deep.waitFor();

      const at = await Promise.all(
        [...busy.above, busy.deep.title].map(async (name) => {
          const entry = shown
            .locator("[data-slot=pad-rail-entry]")
            .filter({ has: page.getByRole("link", { name, exact: true }) });
          const box = (await entry.boundingBox())!;
          const link = (await shown.getByRole("link", { name, exact: true }).boundingBox())!;
          return { x: Math.round(box.x), room: link.width };
        }),
      );
      // Half a rem a level, to the fifth.
      expect(at.map(({ x }) => x - at[0]!.x)).toEqual([0, 8, 16, 24, 32, 40, 40]);
      expect(Math.min(...at.map(({ room }) => room))).toBeGreaterThanOrEqual(150);
      const guides = await shown.locator("[data-slot=pad-rail-branch]").evaluateAll((els) => {
        const probe = document.createElement("i");
        probe.style.color = "var(--border)";
        els[0]!.append(probe);
        const border = getComputedStyle(probe).color;
        probe.remove();
        return els.map((el) => {
          const { borderLeftWidth, borderLeftColor } = getComputedStyle(el);
          return borderLeftWidth === "1px" && borderLeftColor === border;
        });
      });
      expect(guides).toEqual([true, true, true, true, true, false]);
      expect(await violations(page)).toEqual([]);

      // A title cut short is whole in its hint; one that fits has none.
      const hint = page.locator("[data-slot=pad-tooltip-content]");
      await deep.focus();
      await page.keyboard.press("Shift+Tab");
      await page.keyboard.press("Tab");
      await hint.filter({ hasText: busy.deep.title }).waitFor();
      if (width === 1280) {
        await deep.blur();
        await hint.waitFor({ state: "detached" });
        await shown.getByRole("link", { name: busy.hub.title, exact: true }).hover();
        await settled(page);
        expect(await hint.count()).toBe(0);
        await deep.hover();
        await hint.filter({ hasText: busy.deep.title }).waitFor();
      }
    }, 30_000);
  }

  test("the branch holding the open note stays in the rail, past the tenth, as one moves within it", async () => {
    const hub = await app.api.create({ title: "Kept hub" });
    const pages = [];
    for (let i = 10; i < 22; i++)
      pages.push(await app.api.create({ title: `Kept page ${i}`, parent_id: hub.id }));
    const leaves = [];
    for (const { id, title } of pages)
      leaves.push(await app.api.create({ title: `${title}: leaf`, parent_id: id }));
    const last = pages.at(-1)!;
    const sub = await app.api.create({ title: "Kept sub", parent_id: leaves.at(-1)!.id });

    const page = await app.open(1280, `/notes?note=${leaves.at(-1)!.id}`);
    await page.getByPlaceholder("Title").waitFor();
    const shown = await openRail(page);
    await openPages(shown, [hub.title, last.title, leaves.at(-1)!.title]);
    const link = (title: string) => shown.getByRole("link", { name: title, exact: true });
    await link(sub.title).waitFor();
    expect(await link("Kept page 18").count()).toBe(1);
    expect(await link("Kept page 19").count()).toBe(0);

    // Not taken away for a moment and put back while the next note's place is read, which would
    // drop the focus.
    const branch = await link(last.title).elementHandle();
    for (const title of [sub.title, last.title, leaves.at(-1)!.title]) {
      await link(title).click();
      await eventually(async () =>
        expect(await link(title).getAttribute("aria-current")).toBe("page"),
      );
      expect(await branch.evaluate((el) => el.isConnected)).toBe(true);
    }
  });

  for (const width of [320, 390, 721, 1280]) {
    /** What breaks the open page's header, its `crumbs` on one line above everything else in it. */
    const header = async (page: Page, title: Locator) => {
      const root = pageHeader(page);
      const crumbs = (await root.getByRole("navigation").boundingBox())!;
      const below = (await title.boundingBox())!;
      const tops = await root
        .getByRole("button")
        .evaluateAll((els) =>
          els
            .filter((el) => !el.closest("nav") && el.checkVisibility())
            .map((el) => el.getBoundingClientRect().top),
        );
      const problems = [
        ...(await violations(page)),
        ...(await headerProblems(page, { minTitle: width < 721 ? 150 : 160 })),
      ];
      if (crumbs.height > 28) problems.push(`breadcrumbs ${crumbs.height} px tall`);
      const end = crumbs.y + crumbs.height;
      if (Math.min(below.y, ...tops) < end) problems.push("the breadcrumbs share the title's row");
      return problems;
    };
    /** The crumbs in sight, the hidden ones' menu among them, and what that menu holds. */
    const trail = async (page: Page, name: string) => {
      const nav = page.getByRole("navigation", { name, exact: true });
      const shown = await nav.getByRole("button").allTextContents();
      await hiddenPages(page).click();
      await page.getByRole("menu").waitFor();
      const items = await page.getByRole("menuitem").allTextContents();
      const problems = await violations(page);
      await page.keyboard.press("Escape");
      await page.getByRole("menu").waitFor({ state: "detached" });
      return { shown, items, problems };
    };

    test(`at ${width} px: a note six pages deep has its breadcrumbs on one line above its title, the middle ones in a menu`, async () => {
      // Shared, which its header says too.
      await app.api.share(busy.deep.id);
      const page = await app.open(width, `/notes?note=${busy.deep.id}`);
      const nav = page.getByRole("navigation", { name: "Breadcrumb", exact: true });
      const title = page.getByPlaceholder("Title");
      await nav.getByText(busy.hub.title).waitFor();
      if (width >= 721) await page.getByRole("button", { name: "Shared link" }).waitFor();
      expect(await header(page, title)).toEqual([]);
      expect(await trail(page, "Breadcrumb")).toEqual({
        shown: [busy.above[0]!, "", busy.above.at(-1)!],
        items: busy.above.slice(1, -1),
        problems: [],
      });

      // An older version, so its header has Restore too.
      await openHistory(page);
      const history = page.getByRole("region", { name: "History" });
      await history.getByRole("listitem").nth(1).getByRole("button").click();
      await page.getByRole("button", { name: "Restore this version" }).waitFor();
      expect(await header(page, page.getByRole("heading", { level: 1 }))).toEqual([]);
      // Its sheet has room for its tabs and its lines, beside the revisions or under them.
      const sheet = page.locator("[data-slot=pad-history-sheet]");
      await sheet.locator("[data-diff=add]").first().waitFor();
      const { x, width: room } = (await sheet.boundingBox())!;
      const tab = (await sheet.getByRole("tab", { name: "Read" }).boundingBox())!;
      expect(tab.x + tab.width).toBeLessThanOrEqual(x + room);
      const line = (await sheet.locator("[data-diff=add] > :last-child").first().boundingBox())!;
      expect(line.width).toBeGreaterThanOrEqual(150);
      expect(await trail(page, "Breadcrumbs")).toEqual({
        shown: [busy.above[0]!, "", busy.deep.title],
        items: busy.above.slice(1),
        problems: [],
      });

      // From the keyboard, the second of those hidden: the same at any width, so at the narrowest.
      if (width !== 320) return;
      await hiddenPages(page).focus();
      for (const key of ["Enter", "ArrowDown", "Enter"]) await page.keyboard.press(key);
      await eventually(async () => expect(await title.inputValue()).toBe(busy.above[2]!));
      // Two pages above it: both in sight, and no menu.
      await eventually(async () =>
        expect(await nav.getByRole("button").allTextContents()).toEqual(busy.above.slice(0, 2)),
      );
      expect(await header(page, title)).toEqual([]);
    }, 30_000);
  }

  for (const [width, height] of [
    [320, 568],
    [1280, 800],
  ] as const)
    test(`at ${width} px: a Space is picked from a chip that finds it by typing, and every Space given back`, async () => {
      // In no Space, so that is a choice too.
      await app.api.create({ title: `Loose at ${width}` });
      const page = await app.open(width);
      await page.setViewportSize({ width, height });
      const toolbar = page.getByRole("group", { name: "Filters and layout" });
      const chip = toolbar.getByRole("button", { name: /^Space/ });
      const picker = page.getByRole("dialog", { name: "Pick a Space" });
      const says = (text: string) =>
        eventually(async () => expect(await chip.textContent()).toBe(text));
      await says("Space:All");
      expect(await toolbar.getByRole("radiogroup", { name: "Space" }).count()).toBe(0);

      // On a wide screen the toolbar's tracks are on one line; a phone keeps room for its list.
      const boxOf = async (l: Locator) => (await l.boundingBox())!;
      const author = await boxOf(toolbar.getByRole("radiogroup", { name: "Author" }));
      const onItsLine = async (l: Locator) => {
        const { y, height: tall } = await boxOf(l);
        return Math.abs(y + tall / 2 - (author.y + author.height / 2)) <= 2;
      };
      if (width === 1280)
        expect([
          await onItsLine(chip),
          await onItsLine(toolbar.getByRole("radiogroup", { name: "Layout" })),
        ]).toEqual([true, true]);
      else expect((await boxOf(toolbar)).height).toBeLessThanOrEqual(height / 3);
      expect(await violations(page)).toEqual([]);

      await chip.click();
      const choices = () => picker.getByRole("radio").allTextContents();
      await picker.waitFor();
      const all = await choices();
      expect([all.length, all[0], all.at(-1)]).toEqual([12, "All spaces", "No space"]);
      expect(await violations(page)).toEqual([]);
      const room = await boxOf(picker);
      expect([room.x >= 0, room.x + room.width <= width, room.y + room.height <= height]).toEqual([
        true,
        true,
        true,
      ]);
      const find = picker.getByRole("searchbox", { name: "Find a Space" });
      await find.fill("ENGIN");
      await eventually(async () =>
        expect(await choices()).toEqual(["All spaces", "Engineering", "No space"]),
      );
      await picker.getByRole("radio", { name: "Engineering" }).click();
      await picker.waitFor({ state: "detached" });
      await says("Space:Engineering");
      const space = () => new URL(page.url()).searchParams.get("space");
      await eventually(() => expect(space()).toBe(busy.hub.id));
      expect(await violations(page)).toEqual([]);
      if (width === 1280)
        expect(await onItsLine(toolbar.getByRole("radiogroup", { name: "Layout" }))).toBe(true);

      // From the keyboard: what is typed is gone, Enter picks the first found, and the arrows
      // choose with the picker still there.
      await chip.focus();
      await page.keyboard.press("Enter");
      await find.waitFor();
      expect(await find.inputValue()).toBe("");
      await find.fill("no space is called this");
      await picker.getByText("No Space is called").waitFor();
      await find.fill("trav");
      // An Enter that ends an IME's composing is the IME's.
      await find.evaluate((el) =>
        el.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Enter", bubbles: true, isComposing: true }),
        ),
      );
      await settled(page);
      expect(await picker.isVisible()).toBe(true);
      await find.press("Enter");
      await picker.waitFor({ state: "detached" });
      await says("Space:Travel Planning");
      await chip.click();
      await picker.getByRole("radio", { name: "Travel Planning" }).focus();
      await page.keyboard.press("ArrowDown");
      await says("Space:No space");
      await page.keyboard.press("ArrowDown");
      await says("Space:All");
      await page.keyboard.press("Enter");
      await picker.waitFor({ state: "detached" });
      expect(await chip.evaluate((el) => el === document.activeElement)).toBe(true);
      await eventually(() => expect(space()).toBeNull());
    }, 30_000);

  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [721, 800],
    [1280, 800],
  ] as const)
    test(`at ${width} px: a hub's subpages and what links to it lead with their counts, both in sight`, async () => {
      const page = await app.open(width, `/notes?note=${busy.hub.id}`);
      await page.setViewportSize({ width, height });
      const area = page.locator("[data-slot=pad-note-links]");
      const part = (name: string) => area.getByRole("navigation", { name, exact: true });
      const subpages = part("Subpages");
      const linked = part("Linked from");
      const notes = (nav: Locator) => nav.locator("button[data-slot=pad-quiet-link]").count();
      await linked.getByRole("heading").waitFor();
      await subpages.getByRole("heading").waitFor();
      const said = async (nav: Locator) =>
        (await nav.getByRole("heading").textContent())!.match(/^(.*) · (\d+)$/)!.slice(1);
      const [label, under] = await said(subpages);
      const [from, back] = await said(linked);
      expect([label, from]).toEqual(["Subpages", "Linked from"]);
      expect(Math.min(Number(under), Number(back))).toBeGreaterThan(30);

      /** Whether `l` is whole in the area's sight, unscrolled. */
      const inSight = async (l: Locator) => {
        const [outer, inner] = [(await area.boundingBox())!, (await l.boundingBox())!];
        return inner.y >= outer.y && inner.y + inner.height <= outer.y + outer.height;
      };
      for (const l of [
        subpages.getByRole("button", { name: "Subpage" }),
        subpages.getByRole("link", { name: "Open in list →" }),
        subpages.getByRole("button", { name: `Show all ${under}` }),
        linked.getByRole("heading"),
      ])
        expect(await inSight(l)).toBe(true);
      const few = width >= 721 ? 8 : 4;
      expect([await notes(subpages), await notes(linked)]).toEqual([few, few]);
      expect(await violations(page)).toEqual([]);

      const all = subpages.getByRole("button", { name: `Show all ${under}` });
      await all.focus();
      await page.keyboard.press("Enter");
      await eventually(async () => expect(await notes(subpages)).toBe(Number(under)));
      const less = subpages.getByRole("button", { name: "Show less" });
      expect(await less.getAttribute("aria-expanded")).toBe("true");
      // The focus stays, the other list as it was, and the area no taller than its share.
      expect(await less.evaluate((el) => el === document.activeElement)).toBe(true);
      expect(await notes(linked)).toBe(few);
      expect((await area.boundingBox())!.height).toBeLessThanOrEqual(height * 0.3 + 1);
      expect(await violations(page)).toEqual([]);

      // Another note starts again from a few.
      await subpages.getByRole("button", { name: "Architecture decisions", exact: true }).click();
      await subpages.getByRole("button", { name: /details$/ }).waitFor();
      await page.goBack();
      await all.waitFor();

      const list = subpages.getByRole("link", { name: "Open in list →" });
      expect(await list.getAttribute("href")).toBe(`/notes?q=in%3A${busy.hub.id}&layout=list`);
      await list.click();
      await eventually(() => {
        const at = new URL(page.url());
        expect([at.pathname, at.searchParams.get("q"), at.searchParams.get("layout")]).toEqual([
          "/notes",
          `in:${busy.hub.id}`,
          "list",
        ]);
      });
    }, 30_000);

  for (const [width, height, few] of [
    [390, 844, 4],
    [1280, 800, 8],
  ] as const)
    test(`at ${width} px: Home shows ${few} Spaces and ${few} views, the rest one press away, and Recent near`, async () => {
      const page = await app.open(width, "/");
      await page.setViewportSize({ width, height });
      const section = (name: string) => page.getByRole("region", { name, exact: true });
      const links = (name: string) => section(name).getByRole("link").count();
      const recent = section("Recent");
      await recent.getByRole("listitem").first().waitFor();
      await section("Spaces").getByRole("link").first().waitFor();
      // All notes, then the saved views.
      const counts = async () => [await links("Spaces"), await links("Views")];
      await eventually(async () => expect(await counts()).toEqual([few, few + 1]));
      const top = async () => Math.round((await recent.boundingBox())!.y);
      const near = await top();
      expect(near).toBeLessThan(height);

      const { titles, names } = {
        titles: (await app.call<{ title: string }[]>("GET", "/api/spaces")).map((s) => s.title),
        names: (await app.call<{ name: string }[]>("GET", "/api/views")).map((v) => v.name),
      };
      for (const [name, all, label] of [
        ["Spaces", titles, "spaces"],
        ["Views", ["All notes", ...names], "views"],
      ] as const) {
        const whole = label === "views" ? all.length - 1 : all.length;
        const shown = () => section(name).getByRole("link").allTextContents();
        const before = await shown();
        // The first of them, in the order they come.
        expect(before).toEqual(all.slice(0, before.length));
        await section(name)
          .getByRole("button", { name: `Show all ${whole} ${label}` })
          .focus();
        await page.keyboard.press("Enter");
        await eventually(async () => expect(await shown()).toEqual([...all]));
        const fewer = section(name).getByRole("button", { name: "Show fewer" });
        expect(await fewer.evaluate((el) => el === document.activeElement)).toBe(true);
        expect(await violations(page)).toEqual([]);
        await page.keyboard.press("Enter");
        await eventually(async () => expect(await shown()).toEqual(before));
      }
      expect(await top()).toBe(near);

      // Gone somewhere and back, it starts again from a few.
      await section("Spaces")
        .getByRole("button", { name: /^Show all/ })
        .click();
      await page.goto("/notes");
      await page.goBack();
      await eventually(async () => expect(await counts()).toEqual([few, few + 1]));
    }, 30_000);

  /** The board: what scrolls sideways, and each column's cards. */
  const boardOf = (page: Page) => page.locator("[data-slot=pad-board]");
  const cardsIn = (page: Page, column: string) =>
    boardOf(page)
      .getByRole("region", { name: column, exact: true })
      .first()
      .locator("[data-slot=pad-board-cards]");

  for (const name of ["board", "swimlanes"] as const)
    test(`a ${name} of six columns keeps its headings and its sideways scrollbar in sight`, async () => {
      const page = await app.open(1280, `/notes?view=${encodeURIComponent(busy[name])}`);
      await page.setViewportSize({ width: 1280, height: 600 });
      const notes = page.getByRole("navigation", { name: "Notes" });
      await notes.getByText("Fix the kitchen tap").waitFor();
      const board = boardOf(page);
      const measure = () =>
        board.evaluate((found) => {
          const el = found as HTMLElement;
          const body = el.closest("[data-slot=pad-page-body]")!;
          const { bottom } = el.getBoundingClientRect();
          return {
            inSight: bottom <= body.getBoundingClientRect().bottom && bottom > innerHeight - 60,
            sideways: el.scrollWidth > el.clientWidth,
            // The scrollbar is drawn, at its bottom.
            bar: el.offsetHeight > el.clientHeight,
            bodyScrolls: body.scrollHeight > body.clientHeight,
          };
        });
      expect(await measure()).toEqual({
        inSight: true,
        sideways: true,
        bar: true,
        bodyScrolls: false,
      });

      // Down a column, or all the lanes, its headings stay where they were.
      const heading = notes.getByRole("heading", { name: /^Todo/ });
      const at = (await heading.boundingBox())!.y;
      const scroller = name === "board" ? cardsIn(page, "Todo") : board;
      await scroller.evaluate((el) => el.scrollTo(0, el.scrollHeight));
      await eventually(async () =>
        expect(await scroller.evaluate((el) => el.scrollTop)).toBeGreaterThan(100),
      );
      expect((await heading.boundingBox())!.y).toBe(at);
      if (name === "board")
        expect(await cardsIn(page, "Doing").evaluate((el) => el.scrollTop)).toBe(0);

      // Sideways to the last column, whole, its own heading over it.
      await board.evaluate((el) => el.scrollTo(el.scrollWidth, el.scrollTop));
      const done = notes.getByRole("heading", { name: /^Done/ });
      await eventually(async () => {
        const box = (await done.boundingBox())!;
        expect(box.x + box.width).toBeLessThanOrEqual(1280);
      });
      const covered = await done.evaluate((el) => {
        const { x, y, width, height } = el.getBoundingClientRect();
        return !el.contains(document.elementFromPoint(x + width / 2, y + height / 2));
      });
      expect(covered).toBe(false);
      expect(await violations(page)).toEqual([]);
    }, 30_000);

  test("a phone's board stacks its columns, and a board inside a note wraps them: neither scrolls apart", async () => {
    const note = await app.api.create({
      title: "Board inside",
      body: `\`\`\`pad-view\nquery: "#task"\nlayout: board\n\`\`\``,
    });
    for (const [width, path] of [
      [390, `/notes?view=${encodeURIComponent(busy.board)}`],
      [1280, `/notes?note=${note.id}`],
    ] as const) {
      const page = await app.open(width, path);
      const cards = page.locator("[data-slot=pad-board-cards]");
      await cards.getByRole("listitem").first().waitFor();
      const apart = await cards.evaluateAll(
        (els) => els.filter((el) => getComputedStyle(el).overflowY !== "visible").length,
      );
      expect({ width, apart }).toEqual({ width, apart: 0 });
      expect(await violations(page)).toEqual([]);
    }
  });

  test("a board's columns load more as one nears its end, not all at once, and come back where they were", async () => {
    for (let i = 0; i < 120; i++)
      await app.api.create({
        title: `Card ${i}`,
        tags: ["many-cards", `status:${i % 4 ? "todo" : "doing"}`],
      });
    const page = await app.open(1280, "/notes?q=%23many-cards&layout=board");
    const count = () => page.locator("[data-slot=pad-board-cards] > li").count();
    await eventually(async () => expect(await count()).toBe(50));
    await settled(page);
    expect(await count()).toBe(50);
    const todo = cardsIn(page, "Todo");
    const end = () => todo.evaluate((el) => el.scrollTo(0, el.scrollHeight));
    await end();
    await eventually(async () => expect(await count()).toBe(100));
    await end();
    await eventually(async () => expect(await count()).toBe(120));
    expect(await page.getByRole("button", { name: "Load more" }).count()).toBe(0);

    // A note opened from it and closed again: the column is where it was.
    const place = await todo.evaluate((el) => {
      el.scrollTo(0, 1200);
      return el.scrollTop;
    });
    await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>("[data-slot=pad-board-cards]")][0]!
        .querySelectorAll("button")[0]!
        .click(),
    );
    await page.getByPlaceholder("Title").waitFor();
    await page.getByRole("button", { name: "Back to list" }).click();
    await eventually(async () => expect(await todo.evaluate((el) => el.scrollTop)).toBe(place));
  }, 30_000);

  test("a board's columns load more while none has much left to scroll, one of them empty", async () => {
    for (let i = 0; i < 60; i++)
      await app.api.create({
        title: `Short ${i}`,
        tags: ["short-cards", `status:${i % 2 ? "todo" : "doing"}`],
      });
    const page = await app.open(1280, "/");
    // Tall enough for all its cards: there is no scrolling to ask for more with.
    await page.setViewportSize({ width: 1280, height: 4000 });
    await page.goto("/notes?q=%23short-cards&layout=board");
    const cards = page.locator("[data-slot=pad-board-cards] > li");
    await eventually(async () => expect(await cards.count()).toBe(60));
  }, 30_000);

  test("the Space picker stays, as it was opened, when what loaded past the first page offered its Spaces", async () => {
    for (let i = 0; i < 5; i++) {
      const space = await app.api.create({ title: `Far space ${i}`, tags: ["space"] });
      await app.api.create({ title: `Far ${i}`, tags: ["far-spaces"], parent_id: space.id });
    }
    for (let i = 0; i < 50; i++) await app.api.create({ title: `Near ${i}`, tags: ["far-spaces"] });
    const page = await app.open(1280, "/notes?q=%23far-spaces&layout=list");
    const body = page.locator("[data-slot=pad-page-body]");
    const chip = page.getByRole("button", { name: /^Space:/ });
    await eventually(async () => expect(await rows(page)).toBe(50));
    await body.evaluate((el) => el.scrollTo(0, el.scrollHeight));
    await chip.click();
    const picker = page.getByRole("dialog", { name: "Pick a Space" });
    await picker.getByRole("radio", { name: "All spaces" }).focus();
    await page.keyboard.press("ArrowDown");
    await eventually(async () => expect(await chip.textContent()).toBe("Space:Far space 0"));
    await settled(page);
    expect(await picker.isVisible()).toBe(true);
    await page.keyboard.press("Enter");
    await picker.waitFor({ state: "detached" });
    expect(await chip.evaluate((el) => el === document.activeElement)).toBe(true);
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
