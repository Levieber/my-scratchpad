// The open note and its History on the Warm Notebook guidelines (#114): the note's sheet, its
// header, History as a page of its own, and a revision's changes marked by a bar rather than a
// wash. Measured on the rendered page, at the sizes where each rule changes.
import { expect, test } from "bun:test";

import { describeE2E, type App, useApp } from "@test/e2e/support";
import type { Page } from "playwright-core";

import type { Note } from "@/shared/domain";

const sheet = (page: Page) => page.locator('[data-slot="pad-note-sheet"]');
const history = (page: Page) => page.getByRole("region", { name: "History" });
const box = async (page: Page, selector: ReturnType<Page["locator"]>) =>
  (await selector.boundingBox())!;

/** A page with a note under it, its body changed once by someone else. */
async function plan(app: App, title: string): Promise<Note> {
  const parent = await app.api.create({ title: `${title} parent`, body: "above" });
  const note = await app.api.create({
    title,
    body: "Kept line.\n\nGone line.",
    tags: ["sheet"],
    parent_id: parent.id,
  });
  return app.api.update(note.id, { body: "Kept line.\n\nNew line." }, "someone-else");
}

async function openHistory(page: Page, width: number) {
  if (width >= 721) await page.getByRole("button", { name: "History", exact: true }).click();
  else {
    await page.getByRole("button", { name: "More actions" }).click();
    await page.getByRole("menuitem", { name: "History" }).click();
  }
  await history(page).getByRole("listitem").first().waitFor();
}

describeE2E("note page", () => {
  const app = useApp();

  for (const width of [320, 1280, 2560])
    test(`at ${width} px: the note reads on one sheet, its tags and Read | Write on top, under a header with its breadcrumbs`, async () => {
      const note = await plan(app, `Sheet ${width}`);
      const page = await app.open(width, `/?note=${note.id}`);
      await page.getByPlaceholder("Title").waitFor();

      const header = page.locator('[data-slot="pad-note-header"]');
      await header
        .getByRole("navigation", { name: "Breadcrumb" })
        .getByText(`Sheet ${width} parent`)
        .waitFor();
      expect(await header.getByPlaceholder("Title").count()).toBe(1);

      const tags = sheet(page).getByRole("textbox", { name: "Tags" });
      const read = sheet(page).getByRole("tab", { name: "Read" });
      await read.waitFor();
      expect(await sheet(page).getByRole("tab", { name: "Write" }).count()).toBe(1);
      expect(await tags.count()).toBe(1);
      // The text on the sheet itself: no frame of its own inside it.
      const text = sheet(page).getByRole("tabpanel");
      await text.getByText("New line.").waitFor();
      const look = await sheet(page).evaluate((el) => {
        const s = getComputedStyle(el);
        const probe = document.createElement("div");
        probe.style.background = "var(--card)";
        probe.style.borderColor = "var(--border)";
        document.body.append(probe);
        const want = getComputedStyle(probe);
        const out = {
          background: s.backgroundColor === want.backgroundColor,
          border: s.borderTopColor === want.borderColor,
          framesInside: [...el.querySelectorAll('[role="tabpanel"] *')].filter(
            (c) => parseFloat(getComputedStyle(c).borderTopWidth) > 0,
          ).length,
        };
        probe.remove();
        return out;
      });
      expect(look).toEqual({ background: true, border: true, framesInside: 0 });

      // The note stretches across the canvas beside the rail at every desktop size (no narrow cap).
      const main = await box(page, page.locator('[data-slot="pad-note"]'));
      const s = await box(page, sheet(page));
      const h = await box(page, header);
      expect(Math.abs(s.x - main.x - (main.x + main.width - (s.x + s.width)))).toBeLessThan(24);
      expect(Math.abs(h.width - main.width)).toBeLessThanOrEqual(1);
      if (width === 1280) expect(s.width).toBeGreaterThan(900);
      if (width === 2560) expect(s.width).toBeGreaterThan(1800);

      // Subpages and backlinks scroll below the sheet past a share of the screen.
      expect(
        await page
          .locator('[data-slot="pad-note-links"]')
          .evaluate((el) => getComputedStyle(el).overflowY),
      ).toBe("auto");
    });

  for (const width of [390, 1280, 2560])
    test(`at ${width} px: History is a page of its own, the note named in its breadcrumbs, Restore in its header`, async () => {
      const note = await plan(app, `History page ${width}`);
      const page = await app.open(width, `/?note=${note.id}`);
      await page.getByPlaceholder("Title").waitFor();
      await openHistory(page, width);

      const header = page.locator('[data-slot="pad-page-header"]');
      await header.getByRole("heading", { level: 1, name: "History" }).waitFor();
      await header
        .getByRole("navigation", { name: "Breadcrumbs" })
        .getByRole("button", { name: `History page ${width}`, exact: true })
        .waitFor();
      // The current revision has nothing to restore; an older one does, from the header.
      const restore = header.getByRole("button", { name: "Restore this version" });
      expect(await restore.count()).toBe(0);
      await history(page).getByRole("listitem").nth(1).getByRole("button").click();
      await restore.waitFor();

      const list = await box(page, history(page).getByRole("list"));
      const tabs = await box(page, history(page).getByRole("tablist"));
      if (width >= 1280) {
        // Beside: the list on the left, the revision on its right, from the same top.
        expect(list.x + list.width).toBeLessThanOrEqual(tabs.x);
        expect(Math.abs(list.y - tabs.y)).toBeLessThan(40);
      } else expect(list.y + list.height).toBeLessThanOrEqual(tabs.y);
      // History fills the canvas beside the rail at every desktop width (no 1440 px cap).
      const frame = await box(page, page.locator('[data-slot="pad-page-body"]'));
      const canvas = await box(page, page.locator('[data-slot="pad-page"]'));
      expect(Math.abs(frame.width - canvas.width)).toBeLessThanOrEqual(1);
      if (width === 2560) expect(frame.width).toBeGreaterThan(1800);
      await page.locator('[data-slot="pad-history-sheet"]').waitFor();

      await header.getByRole("button", { name: "Back to note" }).click();
      await history(page).waitFor({ state: "detached" });
      await page.getByPlaceholder("Title").waitFor();
    });

  test("Changes and Diff mark a change with a 3 px bar, the prose itself left uncoloured", async () => {
    const note = await plan(app, "Bars");
    const page = await app.open(1280, `/?note=${note.id}`);
    await page.getByPlaceholder("Title").waitFor();
    await openHistory(page, 1280);

    const diff = history(page).getByLabel("Changes to the text");
    const added = diff.locator('[data-diff="add"]');
    const removed = diff.locator('[data-diff="del"]');
    await added.first().waitFor();
    const row = async (l: typeof added) =>
      l.first().evaluate((el) => {
        const s = getComputedStyle(el);
        return { bar: s.borderLeftWidth, sign: el.querySelector("[data-diff-sign]")?.textContent };
      });
    expect(await row(added)).toEqual({ bar: "3px", sign: "+" });
    expect(await row(removed)).toEqual({ bar: "3px", sign: "−" });
    // A line number in the gutter, quiet beside the text.
    expect(await added.first().locator("[data-diff-line]").textContent()).toMatch(/^\d+$/);

    await history(page).getByRole("tab", { name: "Changes" }).click();
    const changes = history(page).getByRole("article", { name: "Changes in this version" });
    const mark = async (role: "insertion" | "deletion", text: string) =>
      changes
        .getByRole(role)
        .filter({ hasText: text })
        .first()
        .evaluate((el) => {
          const s = getComputedStyle(el);
          return { bar: s.borderLeftWidth, wash: s.backgroundColor };
        });
    expect(await mark("insertion", "New line.")).toEqual({ bar: "3px", wash: "rgba(0, 0, 0, 0)" });
    expect(await mark("deletion", "Gone line.")).toEqual({ bar: "3px", wash: "rgba(0, 0, 0, 0)" });
  });
});
