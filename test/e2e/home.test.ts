// Home and Spaces hub: `/` front door with quick-search, Spaces cards, Views strip and
// Recent notes; `/notes` for All notes; legacy `/?…` links preserved; every screen size checked.
import { expect } from "bun:test";

import { sameNames } from "@test/e2e/a11y";
import {
  describeE2E,
  eventually,
  rail,
  railViews,
  test,
  useApp,
  violations,
} from "@test/e2e/support";
import type { Page } from "playwright-core";

const cardColumns = (page: Page) =>
  page.evaluate(() => {
    const cards = [
      ...document.querySelectorAll("[data-slot=pad-spaces-grid] [data-slot=pad-card]"),
    ];
    if (cards.length === 0) return 0;
    const firstTop = Math.round(cards[0]!.getBoundingClientRect().top);
    return cards.filter((c) => Math.abs(Math.round(c.getBoundingClientRect().top) - firstTop) <= 4)
      .length;
  });

describeE2E("Home and Spaces hub", () => {
  const app = useApp();

  test("empty state explains how to tag kind:space and New space starts a space note", async () => {
    const page = await app.open(1280, "/");
    const heading = page.getByRole("heading", { level: 1, name: "Home" });
    await heading.waitFor();
    expect(await page.title()).toStartWith("Home · ");
    expect(
      await rail(page)
        .getByRole("link", { name: "Home", exact: true })
        .getAttribute("aria-current"),
    ).toBe("page");

    const spacesSection = page.getByRole("region", { name: "Spaces" });
    await spacesSection.getByText(/Tag any page #kind:space to pin it here/i).waitFor();
    await spacesSection.getByRole("button", { name: "New space" }).click();
    await page.getByPlaceholder("Title").waitFor();
    // A property is a row of the Properties drawer, not part of the tags field.
    expect(await page.getByRole("button", { name: /^Properties/ }).textContent()).toContain("1");
  });

  test("Home shows Spaces (pinned first, counts, optional checklists), Views pills and Recent notes", async () => {
    const blog = await app.api.create({
      title: "Blog",
      body: "# Blog\n\nDrafts, outlines & published posts",
      tags: ["kind:space", "writing"],
    });
    const post = await app.api.create({
      title: "Why we built a scratchpad",
      body: "# Why we built a scratchpad\nMost notes apps assume one author.\n- [x] Outline\n- [ ] Screenshots",
      tags: ["blog", "draft"],
      parent_id: blog.id,
    });
    const launch = await app.api.create({
      title: "Launch plan",
      body: "# Launch plan\nBeta rollout, press kit & feedback\n- [x] Ship beta\n- [x] Docs\n- [ ] Press kit",
      tags: ["kind:space", "project"],
    });
    await fetch(new URL(`/api/pins/${launch.id}`, app.server.url), { method: "PUT" });
    const finances = await app.api.create({
      title: "Finances",
      body: "# Finances\nMonthly budget, bills & tax notes",
      tags: ["kind:space"],
    });
    await fetch(new URL("/api/notes", app.server.url), {
      method: "POST",
      headers: { "content-type": "application/json", "x-pad-author": "claude" },
      body: JSON.stringify({
        title: "Cloud hosting — $142",
        body: "Railway $20, Anthropic API $84",
        parent_id: finances.id,
      }),
    });
    await app.api.create({
      title: "Home & Life",
      body: "# Home & Life\nRecipes, maintenance & trips",
      tags: ["kind:space"],
    });
    await app.api.saveView({ name: "Tasks", query: "#blog", layout: "board" });

    const page = await app.open(1280, "/");
    await page.getByRole("heading", { level: 1, name: "Home" }).waitFor();

    // Home sits at the top of the rail, above Views and Pages.
    const railOrder = await rail(page).evaluate((aside) => {
      const home = aside.querySelector('a[href="/"]');
      const views = aside.querySelector('fieldset[data-slot="pad-rail-group"]');
      return Boolean(
        home && views && home.compareDocumentPosition(views) & Node.DOCUMENT_POSITION_FOLLOWING,
      );
    });
    expect(railOrder).toBe(true);

    // Quick-search bar focuses search on click.
    const quickSearch = page
      .locator("main")
      .getByRole("button", { name: /Search notes, spaces, or views/i });
    await quickSearch.click();
    const railSearch = rail(page).getByRole("combobox", { name: "Search" });
    await eventually(async () =>
      expect(await railSearch.evaluate((el) => el === document.activeElement)).toBe(true),
    );

    // Spaces grid: pinned Launch plan first, checklist shown only on Launch plan, not Blog/Finances.
    const spacesSection = page.getByRole("region", { name: "Spaces" });
    await spacesSection.getByRole("link", { name: "Launch plan" }).waitFor();
    const titles = await spacesSection
      .locator("[data-slot=pad-card] [data-slot=pad-cover-button]")
      .allTextContents();
    expect(titles[0]).toBe("Launch plan");
    expect(titles).toContain("Blog");
    expect(titles).toContain("Finances");
    expect(titles).toContain("Home & Life");

    const launchCard = spacesSection.locator("[data-slot=pad-card]", { hasText: "Launch plan" });
    expect(await launchCard.textContent()).toContain("2/3");
    expect(await launchCard.textContent()).toContain("Beta rollout, press kit & feedback");

    const blogCard = spacesSection.locator("[data-slot=pad-card]", { hasText: "Blog" });
    expect(await blogCard.textContent()).toContain("1 note");
    expect(await blogCard.textContent()).toContain("Drafts, outlines & published posts");
    expect(await blogCard.textContent()).not.toMatch(/\d+\/\d+/);

    // Views strip: All notes first + saved views; clicking a pill jumps to /notes.
    const viewsSection = page.getByRole("region", { name: "Views" });
    await viewsSection.getByRole("link", { name: "All notes" }).waitFor();
    await viewsSection.getByRole("link", { name: "Tasks" }).click();
    await page.getByRole("heading", { level: 1, name: "Tasks" }).waitFor();
    expect(new URL(page.url()).pathname).toBe("/notes");
    await page.locator("nav[aria-label=Notes][data-layout=board]").waitFor();

    // Return to Home via the rail, open a Space card, then check Recent notes.
    await rail(page).getByRole("link", { name: "Home", exact: true }).click();
    await page.getByRole("heading", { level: 1, name: "Home" }).waitFor();
    expect(new URL(page.url()).pathname).toBe("/");

    // Recent section shows latest notes with preview, parent link, progress and agent badge.
    const recentSection = page.getByRole("region", { name: "Recent" });
    await recentSection.getByRole("button", { name: post.title, exact: true }).waitFor();
    expect(await recentSection.textContent()).toContain("1/2");
    expect(await recentSection.textContent()).toContain("claude");
    expect(await sameNames(page)).toEqual([]);

    // Clicking a Space card opens the Space page.
    await spacesSection.getByRole("link", { name: "Blog" }).click();
    await page.getByPlaceholder("Title").waitFor();
    expect(await page.getByPlaceholder("Title").inputValue()).toBe("Blog");
    expect(new URL(page.url()).searchParams.get("note")).toBe(blog.id);

    // Clicking a Recent row opens that note.
    await rail(page).getByRole("link", { name: "Home", exact: true }).click();
    await page.getByRole("heading", { level: 1, name: "Home" }).waitFor();
    await recentSection.getByRole("button", { name: post.title, exact: true }).click();
    await page.getByPlaceholder("Title").waitFor();
    // The field is the previous note's until the clicked one has been read.
    await eventually(async () =>
      expect(await page.getByPlaceholder("Title").inputValue()).toBe(post.title),
    );

    // /notes opens All notes directly and marks All notes current in rail.
    await page.goto("/notes");
    await page.getByRole("heading", { level: 1, name: "All notes" }).waitFor();
    expect(
      await railViews(page)
        .getByRole("link", { name: "All notes", exact: true })
        .getAttribute("aria-current"),
    ).toBe("page");

    // Legacy query addresses on / keep working cleanly.
    await page.goto(`/?note=${blog.id}`);
    await page.getByPlaceholder("Title").waitFor();
    expect(await page.getByPlaceholder("Title").inputValue()).toBe("Blog");

    await page.goto("/?q=%23blog&layout=grid");
    await page.locator("nav[aria-label=Notes][data-layout=grid]").waitFor();
    // #blog is the Tasks view's search: the address names the view, shown as the link asked.
    await eventually(() => expect(new URL(page.url()).searchParams.get("view")).toBe("Tasks"));
    expect(new URL(page.url()).searchParams.get("layout")).toBe("grid");

    await page.goto("/?view=Tasks");
    await page.getByRole("heading", { level: 1, name: "Tasks" }).waitFor();
    await page.locator("nav[aria-label=Notes][data-layout=board]").waitFor();
  }, 30_000);

  test("Home fills the wide canvas and adapts cleanly across every screen size (320 px to 2560 px)", async () => {
    for (const title of ["Area One", "Area Two", "Area Three", "Area Four"]) {
      await app.api.create({
        title,
        body: `# ${title}\nShort summary for ${title}`,
        tags: ["kind:space"],
      });
    }
    const page = await app.open(320, "/");
    await page.getByRole("heading", { level: 1, name: "Home" }).waitFor();
    await page.getByRole("link", { name: "Area Four" }).waitFor();

    const checks: [number, number, number][] = [
      [320, 568, 2],
      [390, 844, 2],
      [720, 800, 2],
      [721, 800, 2],
      [1280, 800, 4],
      [1920, 1080, 4],
      [2560, 1440, 4],
    ];
    for (const [width, height, expectedCols] of checks) {
      await page.setViewportSize({ width, height });
      await eventually(async () => expect(await cardColumns(page)).toBe(expectedCols));
      expect([width, await violations(page)]).toEqual([width, []]);
      if (width >= 1280) {
        const widths = await page.evaluate(() => {
          const main = document.querySelector("main[data-slot=pad-page]")!.getBoundingClientRect();
          const body = document.querySelector("[data-slot=pad-page-body]")!.getBoundingClientRect();
          return {
            main: Math.round(main.width),
            body: Math.round(body.width),
            leftDiff: Math.abs(Math.round(body.left - main.left)),
          };
        });
        expect(widths.leftDiff).toBeLessThanOrEqual(1);
        expect(widths.body).toBeGreaterThanOrEqual(widths.main - 2);
      }
    }

    // On a 320 px phone, clicking the Home quick-search bar opens search on /notes and focuses it.
    await page.setViewportSize({ width: 320, height: 568 });
    await page
      .locator("main")
      .getByRole("button", { name: /Search notes, spaces/i })
      .click();
    await page.getByRole("heading", { level: 1, name: "All notes" }).waitFor();
    const search = page.locator("main").getByRole("combobox", { name: "Search" });
    await eventually(async () =>
      expect(await search.evaluate((el) => el === document.activeElement)).toBe(true),
    );
  }, 30_000);
});
