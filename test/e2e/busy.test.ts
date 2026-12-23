// A scratchpad in use for months: more notes than a page loads, a long tail of tags, more saved
// views than fit on a line. The list keeps the screen and every note, tag and view stays in reach.
import { beforeAll, expect } from "bun:test";

import { type Busy, seedBusy } from "@test/e2e/busy-seed";
import { hiddenPages, openHistory, openPages, openRail } from "@test/e2e/steps";
import {
  describeE2E,
  eventually,
  headerProblems,
  pageHeader,
  railViews,
  settled,
  test,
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
    // The notes' page body is what scrolls, the list in it.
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
    // As many as fit on one line, however many tags there are.
    const tops = await inline.evaluateAll((els) =>
      els.map((el) => Math.round(el.getBoundingClientRect().top)),
    );
    expect(tops.length).toBeGreaterThan(0);
    expect(new Set(tops).size).toBe(1);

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

  test("a property's values are not tag chips: they are found in the tag picker and the Properties control", async () => {
    for (let i = 0; i < 12; i++)
      await app.api.create({ title: `Due ${i}`, tags: ["chipcheck", `due:2031-01-${10 + i}`] });
    const page = await app.open(1280, "/?q=%23chipcheck");
    const tags = page.getByRole("group", { name: "Tags", exact: true });
    await tags.getByRole("button", { name: /#chipcheck/ }).waitFor();
    expect(await tags.getByRole("button", { name: /#due:/ }).count()).toBe(0);
    await page.getByRole("button", { name: /^All \d+ tags$/ }).click();
    await page.getByRole("searchbox", { name: "Find a tag" }).fill("due:2031");
    await eventually(async () =>
      expect(await page.getByRole("group", { name: "All tags" }).getByRole("button").count()).toBe(
        12,
      ),
    );
  }, 30_000);

  // The views are the rail's places, every one of them: the rail scrolls, so none is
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
    test(`at ${width} px the tag chips keep to one line and the tag picker fits`, async () => {
      await seedMany();
      const page = await app.open(width);
      const chips = await page
        .getByRole("group", { name: "Tags" })
        .evaluate((g) => g.getBoundingClientRect().height);
      // One line of 24 px chips, however many tags there are.
      expect(chips).toBeLessThanOrEqual(24);
      await page.getByRole("button", { name: /^All \d+ tags$/ }).click();
      await page.getByRole("searchbox", { name: "Find a tag" }).waitFor();
      expect(await violations(page)).toEqual([]);
    }, 30_000);
});

describeE2E("a note's time", () => {
  const app = useApp();

  // The break showed on a board's card, where the meta line holds a progress bar and an agent's
  // badge before the time: "just" at the end of one line and "now" at the start of the next.
  for (const width of [320, 390])
    test(`at ${width} px a board card's "just now" stays on one line`, async () => {
      const note = await app.api.create({
        title: "A title long enough to fill a phone's row",
        body: "- [ ] one\n- [x] two",
        tags: ["timeline", "status:todo", "alpha", "beta", "gamma"],
      });
      await app.api.update(note.id, { body: "- [ ] one\n- [x] two\nmore" }, "ida");
      const page = await app.open(width, "/?q=%23timeline&layout=board");
      const card = page
        .locator("[data-slot=pad-board] li, nav[aria-label=Notes] section li")
        .first();
      await card.waitFor();
      // Whatever the column's width, the time is never split: every width from a narrow column
      // up, since where the line breaks moves with it.
      const lines = await card.evaluate((el) => {
        const counts = new Set<number>();
        for (let px = 120; px <= 320; px += 4) {
          el.style.width = `${px}px`;
          const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
          for (let n = walker.nextNode(); n; n = walker.nextNode()) {
            const at = n.textContent?.indexOf("just now") ?? -1;
            if (at < 0) continue;
            const range = document.createRange();
            range.setStart(n, at);
            range.setEnd(n, at + "just now".length);
            counts.add(range.getClientRects().length);
          }
        }
        return [...counts];
      });
      expect(lines).toEqual([1]);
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
      const links = (name: string) => page.getByRole("region", { name }).getByRole("link");
      await links("Spaces")
        .nth(few - 1)
        .waitFor();
      // All notes, then the saved views.
      await links("Views").nth(few).waitFor();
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
        shown.getByRole("button", { name: "New", exact: true }),
        shown.getByRole("combobox", { name: "Search" }),
        shown.getByRole("link", { name: "Home", exact: true }),
        shown.getByRole("link", { name: "Shared", exact: true }),
        shown.getByRole("link", { name: "Docs", exact: true }),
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
