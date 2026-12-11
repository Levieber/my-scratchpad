// One scrollbar for each thing that scrolls, at the edge of what it scrolls: a page's column (the
// notes', Settings') and the rail's places scroll on their own, and the page itself never does.
// Before, the list scrolled the width of the window (its scrollbar at the window's edge, far from
// the notes), and Settings scrolled twice, the page and its column, each with its own bar.
import { expect, test } from "bun:test";

import { describeE2E, eventually, rail, scrollers, useApp } from "@test/e2e/support";

describeE2E("scrolling", () => {
  const app = useApp();
  let seeded: Promise<unknown> | null = null;
  const seed = () =>
    (seeded ??= (async () => {
      for (let i = 0; i < 30; i++)
        await app.api.create({ title: `Scrolling ${i}`, body: "A line.\n\nAnother.", tags: ["s"] });
    })());

  // Since #113 the notes are a Page: the list scrolls in its body, as Settings does.
  test("the list scrolls in its page's column, lined up with the toolbar above it", async () => {
    await seed();
    const page = await app.open(1280);
    const list = page.getByRole("navigation", { name: "Notes" });
    await list.getByRole("listitem").first().waitFor();
    await eventually(async () =>
      expect((await scrollers(page)).map((s) => s.name)).toEqual(["div.pad-page-body"]),
    );
    const [body] = await scrollers(page);
    // The page's column beside the rail, not the window: its scrollbar beside the notes.
    expect(body!.left).toBeGreaterThanOrEqual(248);
    expect(body!.scrollbar).toBeGreaterThan(0);
    // #113: the toolbar spans the canvas in every layout, and the list fills the frame under it.
    const toolbar = (await page.locator("[data-slot=pad-page-toolbar]").boundingBox())!;
    expect(toolbar.width).toBeGreaterThan(840);
    expect(Math.abs(body!.left - toolbar.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(body!.right - (toolbar.x + toolbar.width))).toBeLessThanOrEqual(1);
  }, 30_000);

  test("a note open on the canvas: the page itself never scrolls", async () => {
    await seed();
    const note = await app.api.create({ title: "Open alone" });
    const page = await app.open(1280, `/?note=${note.id}`);
    await page.getByPlaceholder("Title").waitFor();
    await page.setViewportSize({ width: 1280, height: 240 });
    await eventually(async () =>
      expect((await scrollers(page)).map((s) => s.name)).not.toContain("html"),
    );
  }, 30_000);

  for (const width of [390, 1280])
    test(`at ${width} px Settings scrolls in one place, its column, never the page`, async () => {
      await seed();
      const page = await app.open(width, "/settings");
      // Short enough that Settings scrolls, and the rail's navigation beside it on a wide screen.
      await page.setViewportSize({ width, height: 360 });
      await page.getByRole("heading", { name: "Data" }).waitFor();
      const expected =
        width >= 721 ? ["nav[Workspace navigation]", "div.pad-page-body"] : ["div.pad-page-body"];
      await eventually(async () =>
        expect((await scrollers(page)).map((s) => s.name)).toEqual(expected),
      );
      // The page's body fills the full canvas beside the rail (`wide`).
      const body = (await scrollers(page)).at(-1);
      if (width === 1280) expect(body!.right - body!.left).toBeGreaterThan(900);
    }, 30_000);

  // With no room for the places between what stays put, they would scroll in a sliver.
  for (const height of [320, 540])
    test(`in a window ${height} px tall the rail's navigation scrolls as one, its utility links in it`, async () => {
      await seed();
      const page = await app.open(1280);
      await page.setViewportSize({ width: 1280, height });
      const nav = rail(page).getByRole("navigation", { name: "Workspace navigation" });
      const api = nav.getByRole("link", { name: "API", exact: true });
      await api.waitFor();
      await eventually(async () =>
        expect(await nav.evaluate((el) => getComputedStyle(el).overflowY)).toBe("auto"),
      );
      expect((await scrollers(page)).map((s) => s.name)).not.toContain("div.pad-rail-groups");
      await nav.evaluate((el) => el.scrollTo(0, el.scrollHeight));
      const [end, box] = [(await api.boundingBox())!, (await nav.boundingBox())!];
      expect(end.y + end.height).toBeLessThanOrEqual(box.y + box.height);
      // The header and the footer are outside it.
      expect(await nav.getByRole("combobox").count()).toBe(0);
      expect(await nav.getByRole("radiogroup").count()).toBe(0);
    });

  for (const path of ["/agents", "/shared", "/trash"] as const)
    test(`at 1280 px ${path} scrolls in its full-canvas column beside the rail`, async () => {
      await seed();
      const page = await app.open(1280, path);
      await page.setViewportSize({ width: 1280, height: 360 });
      await page.locator("[data-slot=pad-page-section]").first().waitFor();
      // Ensure enough content to overflow the body even when empty.
      await page.setViewportSize({ width: 1280, height: 320 });
      await eventually(async () =>
        expect((await scrollers(page)).map((s) => s.name)).toContain("nav[Workspace navigation]"),
      );
      expect((await scrollers(page)).map((s) => s.name)).not.toContain("html");
      const body = (await page.locator("[data-slot=pad-page-body]").boundingBox())!;
      expect(body.x).toBeGreaterThanOrEqual(248);
      expect(body.width).toBeGreaterThan(900);
    }, 30_000);
});
