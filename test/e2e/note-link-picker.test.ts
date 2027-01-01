// Standardized CaretList and note-link picker in a real browser: title-first ranking past 8
// matches, disambiguating Space/parent/tag context, scrolling and keyboard navigation, empty
// state, "Browse all…" handoff with Space/tag filters, toolbar & Mod+Shift+K insertion, and
// responsive layout from 320 px to 2560 px.
import { expect } from "bun:test";

import {
  describeE2E,
  eventually,
  holdNext,
  openNote,
  poll,
  test,
  useApp,
  violations,
} from "@test/e2e/support";
import type { Route } from "playwright-core";

describeE2E("note link picker", () => {
  const app = useApp();

  test("ranks title matches first past 8 notes, shows disambiguating context, scrolls and navigates by keyboard", async () => {
    const [eng, personal] = await Promise.all([
      app.api.create({ title: "Engineering", tags: ["kind:space"] }),
      app.api.create({ title: "Personal", tags: ["kind:space"] }),
    ]);
    const backend = await app.api.create({ title: "Backend", parent_id: eng.id });

    // Create 10 body-only matches newer than the title matches, plus substring, prefix, and exact.
    const exact = await app.api.create({
      title: "Launch",
      body: "core",
      parent_id: backend.id,
      tags: ["release", "q4"],
    });
    const prefix = await app.api.create({
      title: "Launch checklist",
      body: "steps",
      parent_id: personal.id,
      tags: ["ops"],
    });
    const substring = await app.api.create({
      title: "Post-launch review",
      body: "retro",
      parent_id: eng.id,
    });
    for (let i = 1; i <= 10; i++) {
      await app.api.create({
        title: `Weekly log ${i}`,
        body: `Discussed launch readiness item ${i}`,
        parent_id: eng.id,
      });
    }
    await app.api.create({ title: "Draft memo", body: "" });

    const page = await app.open(1280);
    await openNote(page, "Draft memo");
    await page.getByRole("tab", { name: "Write" }).click();
    const body = page.getByLabel("Body");
    await body.click();
    await page.keyboard.type("See [[launch");

    const listbox = page.getByRole("listbox", { name: "Link to a note" });
    const options = listbox.getByRole("option");
    await eventually(async () => expect(await options.count()).toBe(13));

    // Title-first order: exact, then prefix, then substring, then body matches.
    const labels = await listbox.locator('[data-slot="pad-caret-option-label"]').allTextContents();
    expect(labels.slice(0, 3)).toEqual(["Launch", "Launch checklist", "Post-launch review"]);

    // Disambiguating secondary context: Space / parent and quiet tags.
    const secondaries = await listbox
      .locator('[data-slot="pad-caret-option-secondary"]')
      .allTextContents();
    expect(secondaries[0]).toBe("Engineering / Backend · #release #q4");
    expect(secondaries[1]).toBe("Personal · #ops");
    expect(secondaries[2]).toBe("Engineering");

    // Scrollable past 8 items and keyboard navigation with PageDown/PageUp/ArrowDown/ArrowUp.
    const overflow = await listbox.evaluate((el) => el.scrollHeight > el.clientHeight);
    expect(overflow).toBe(true);

    await page.keyboard.press("PageDown");
    await eventually(async () =>
      expect(await options.nth(6).getAttribute("aria-selected")).toBe("true"),
    );
    const scrolledDown = await listbox.evaluate((el) => el.scrollTop);
    expect(scrolledDown).toBeGreaterThan(0);

    await page.keyboard.press("PageUp");
    await eventually(async () =>
      expect(await options.nth(0).getAttribute("aria-selected")).toBe("true"),
    );
    await page.keyboard.press("ArrowDown");
    await eventually(async () =>
      expect(await options.nth(1).getAttribute("aria-selected")).toBe("true"),
    );
    // Focus stays in the textarea throughout.
    expect(await body.evaluate((el) => el === document.activeElement)).toBe(true);

    // Tab picks the highlighted prefix match and puts the cursor right after the inserted link.
    await page.keyboard.press("Tab");
    const expectedPrefix = `See [[${prefix.id}|Launch checklist]]`;
    await eventually(async () => expect(await body.inputValue()).toBe(expectedPrefix));
    expect(await body.evaluate((el) => (el as HTMLTextAreaElement).selectionStart)).toBe(
      expectedPrefix.length,
    );

    // Unused ids referenced so the test asserts against seeded exact/substring notes too.
    expect(exact.id).toBeTruthy();
    expect(substring.id).toBeTruthy();
  }, 30_000);

  test("empty state, Browse all… handoff with Space/tag filters, toolbar button, and Mod+Shift+K vs Mod+K", async () => {
    const [alphaSpace, betaSpace] = await Promise.all([
      app.api.create({ title: "Alpha Space", tags: ["kind:space"] }),
      app.api.create({ title: "Beta Space", tags: ["kind:space"] }),
    ]);
    const roadmapAlpha = await app.api.create({
      title: "Roadmap",
      body: "alpha details",
      parent_id: alphaSpace.id,
      tags: ["q4", "priority"],
    });
    const roadmapBeta = await app.api.create({
      title: "Roadmap",
      body: "beta details",
      parent_id: betaSpace.id,
      tags: ["q4"],
    });
    await app.api.create({ title: "Editor host", body: "" });

    const page = await app.open(1280);
    await openNote(page, "Editor host");
    await page.getByRole("tab", { name: "Write" }).click();
    const body = page.getByLabel("Body");
    await body.click();

    // Unmatched [[ query displays empty state while keeping "Browse all…" accessible by keyboard.
    await page.keyboard.type("Check [[no-such-note-xyz");
    const listbox = page.getByRole("listbox", { name: "Link to a note" });
    await eventually(async () =>
      expect(await listbox.textContent()).toContain("No matching notes"),
    );
    const browseBtn = page.getByRole("button", { name: "Browse all…" });
    expect(await browseBtn.isVisible()).toBe(true);

    // Press Enter on the empty state to trigger "Browse all…" directly, pre-filling the search box.
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Link to note" });
    await dialog.waitFor();
    const search = dialog.getByRole("searchbox", { name: "Search notes" });
    expect(await search.inputValue()).toBe("no-such-note-xyz");

    // Narrow to "Roadmap", then filter by Space ("Alpha Space") and tag ("#priority").
    await search.fill("Roadmap");
    const resultList = dialog.getByRole("list", { name: "Matching notes" });
    await eventually(async () => expect(await resultList.getByRole("button").count()).toBe(2));

    await dialog.getByRole("button", { name: /^Space:/ }).click();
    await page.getByRole("radio", { name: "Alpha Space", exact: true }).click();
    await eventually(async () => expect(await resultList.getByRole("button").count()).toBe(1));
    expect(await resultList.textContent()).toContain("Alpha Space");

    await dialog.getByRole("button", { name: /^Tags/ }).click();
    await page
      .getByRole("dialog", { name: "Filter by tags" })
      .getByRole("button", { name: /#priority/ })
      .click();
    await page.keyboard.press("Escape");
    await eventually(async () => expect(await resultList.getByRole("button").count()).toBe(1));

    // Picking replaces the open `[[no-such-note-xyz` cleanly and returns focus right after the link.
    await resultList.getByRole("button").first().click();
    await dialog.waitFor({ state: "detached" });
    const afterFirst = `Check [[${roadmapAlpha.id}|Roadmap]]`;
    await eventually(async () => expect(await body.inputValue()).toBe(afterFirst));
    expect(await body.evaluate((el) => el === document.activeElement)).toBe(true);
    expect(await body.evaluate((el) => (el as HTMLTextAreaElement).selectionStart)).toBe(
      afterFirst.length,
    );

    // Toolbar "Link to note" button opens the picker and inserts at cursor.
    await page.keyboard.type(" and ");
    await page.getByRole("button", { name: "Link to note" }).click();
    await dialog.waitFor();
    await dialog.getByRole("searchbox", { name: "Search notes" }).fill("Roadmap");
    await dialog.getByRole("button", { name: /^Space:/ }).click();
    await page.getByRole("radio", { name: "Beta Space", exact: true }).click();
    await eventually(async () => expect(await resultList.getByRole("button").count()).toBe(1));
    await dialog.getByRole("searchbox", { name: "Search notes" }).press("Enter");
    await dialog.waitFor({ state: "detached" });
    const afterSecond = `${afterFirst} and [[${roadmapBeta.id}|Roadmap]]`;
    await eventually(async () => expect(await body.inputValue()).toBe(afterSecond));
    expect(await body.evaluate((el) => el === document.activeElement)).toBe(true);

    // Mod+Shift+K opens the Insert Link picker; Escape closes it back to the textarea.
    const mod = process.platform === "darwin" ? "Meta" : "Control";
    await page.keyboard.press(`${mod}+Shift+K`);
    await dialog.waitFor();
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "detached" });
    expect(await body.evaluate((el) => el === document.activeElement)).toBe(true);

    // Mod+K still inserts external Markdown links `[text](url)`.
    await page.keyboard.type(" ");
    await page.keyboard.press(`${mod}+k`);
    await eventually(async () => expect(await body.inputValue()).toBe(`${afterSecond} [](url)`));
  }, 35_000);

  test("layout rules hold from 320 px to 2560 px with CaretList and Insert Link dialog open", async () => {
    const space = await app.api.create({ title: "Product Design", tags: ["kind:space"] });
    for (let i = 1; i <= 10; i++) {
      await app.api.create({
        title: `Design spec ${i}`,
        body: "details",
        parent_id: space.id,
        tags: ["design", "spec"],
      });
    }
    const host = await app.api.create({ title: "Spec index", body: "" });

    for (const width of [320, 390, 1280, 2560]) {
      const page = await app.open(width, `/?note=${host.id}`);
      await page.getByRole("tab", { name: "Write" }).click();
      const body = page.getByLabel("Body");
      await body.click();
      await page.keyboard.type("[[Design");
      await page.getByRole("listbox", { name: "Link to a note" }).waitFor();
      expect([width, "caret-list", await violations(page)]).toEqual([width, "caret-list", []]);

      await page.getByRole("button", { name: "Browse all…" }).click();
      await page.getByRole("dialog", { name: "Link to note" }).waitFor();
      // The dialog opens with a short zoom-in animation: measure targets once settled.
      await page.evaluate(() =>
        Promise.allSettled(document.getAnimations().map((a) => a.finished)),
      );
      expect([width, "dialog", await violations(page)]).toEqual([width, "dialog", []]);
      await page.keyboard.press("Escape");
      await page.getByRole("dialog", { name: "Link to note" }).waitFor({ state: "detached" });
    }
  }, 45_000);

  test("Insert a form puts a starter pad-form at the cursor, under the page picked or this note", async () => {
    const budget = await app.api.create({ title: "Budget", body: "ledger" });
    await app.api.create({ title: "Notes to self", body: "start\nend" });

    const page = await app.open(1280);
    await openNote(page, "Notes to self");
    await page.getByRole("tab", { name: "Write" }).click();
    const body = page.getByLabel("Body");

    await body.click();
    await page.keyboard.press("Control+Home");
    await page.keyboard.press("ArrowDown");
    await page.getByRole("button", { name: "Insert a form" }).click();
    await page.getByRole("searchbox", { name: "Search notes" }).fill("Budget");
    await page.locator('[data-slot="pad-note-link-option"]', { hasText: "Budget" }).first().click();
    await eventually(async () => {
      const text = await body.inputValue();
      expect(text).toContain("```pad-form");
      expect(text).toContain(`into = "${budget.id}"`);
      expect(text.startsWith("start\n\n```pad-form")).toBe(true);
    });

    await page.getByRole("button", { name: "Insert a form" }).click();
    await page.getByRole("button", { name: "This note" }).click();
    await eventually(async () => expect(await body.inputValue()).toContain('into = "this"'));
    expect(await violations(page)).toEqual([]);
  }, 30_000);

  test("typing [[ inside a code block opens no link picker", async () => {
    await app.api.create({ title: "Target note" });
    await app.api.create({ title: "Snippets", body: "```toml\n" });
    const page = await app.open(1280);
    await openNote(page, "Snippets");
    await page.getByRole("tab", { name: "Write" }).click();
    const body = page.getByLabel("Body");
    await body.click();
    await page.keyboard.press("Control+End");
    await page.keyboard.type("[[field");
    await eventually(async () => expect(await body.inputValue()).toContain("[[field"));
    expect(await page.getByRole("listbox", { name: "Link to a note" }).count()).toBe(0);
  }, 30_000);

  for (const [name, next] of [
    ["gets no answer", (route: Route) => route.abort()],
    ["hangs", () => {}],
  ] as const)
    test(`the notes still load when a save lands meanwhile and the next one ${name}`, async () => {
      const [landing, unanswered] = [
        await app.api.create({ title: `Edit that lands, then one ${name}`, body: "a" }),
        await app.api.create({ title: `Edit that ${name}`, body: "b" }),
      ];
      await app.api.create({ title: `Zeppelin ${name}`, body: "to link" });
      const page = await app.open(1280);
      const lost = (id: string) => `**/api/notes/${id}`;
      const drop = (route: Route) =>
        route.request().method() === "PATCH" ? route.abort() : route.fallback();
      for (const { id } of [landing, unanswered]) await page.route(lost(id), drop);
      for (const { title } of [landing, unanswered]) {
        await openNote(page, title);
        await page.getByRole("tab", { name: "Write" }).click();
        await page.getByLabel("Body").fill("edited [[");
        await page.keyboard.press("Escape");
        await page.getByText("Saved on this device").first().waitFor();
      }
      const choices = await holdNext(page, /\/api\/notes\?(?=.*q=zeppelin)/);
      await page.getByLabel("Body").fill("");
      await page.getByLabel("Body").pressSequentially("[[zeppelin");
      await choices.started;
      await page.route(lost(unanswered.id), (route) =>
        route.request().method() === "PATCH" ? next(route) : route.fallback(),
      );
      await page.unroute(lost(landing.id), drop);
      await poll(page);
      await eventually(async () =>
        expect((await app.api.get(landing.id)).body).toContain("edited"),
      );
      await page
        .getByRole("listbox", { name: "Link to a note" })
        .getByRole("option", { name: `Zeppelin ${name}` })
        .waitFor();
      await choices.release();
    });
});
