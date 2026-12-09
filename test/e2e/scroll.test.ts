// One scrollbar for each thing that scrolls, at the edge of what it scrolls: a page's column (the
// notes', Settings') and the rail's places scroll on their own, and the page itself never does.
// Before, the list scrolled the width of the window (its scrollbar at the window's edge, far from
// the notes), and Settings scrolled twice, the page and its column, each with its own bar.
import { expect, test } from "bun:test";

import { describeE2E, eventually, scrollers, useApp } from "@test/e2e/support";

describeE2E("scrolling", () => {
  const app = useApp();
  let seeded: Promise<unknown> | null = null;
  const seed = () =>
    (seeded ??= (async () => {
      for (let i = 0; i < 30; i++)
        await app.api.create({ title: `Scrolling ${i}`, body: "A line.\n\nAnother.", tags: ["s"] });
    })());

  // Since #113 the notes are a Page: its body is the list's column, as Settings' is.
  test("the list scrolls in its page's column, lined up with the toolbar above it", async () => {
    await seed();
    const page = await app.open(1280);
    const list = page.getByRole("navigation", { name: "Notes" });
    await list.getByRole("listitem").first().waitFor();
    await eventually(async () =>
      expect((await scrollers(page)).map((s) => s.name)).toEqual(["div.pad-page-body"]),
    );
    const [body] = await scrollers(page);
    // The list's reading column, centred beside the rail, not the window: its scrollbar beside
    // the notes.
    expect(body!.right - body!.left).toBeLessThanOrEqual(840);
    expect(body!.left).toBeGreaterThan(248);
    expect(body!.scrollbar).toBeGreaterThan(0);
    // #113: the toolbar spans the canvas in every layout, so it stays put when the layout
    // changes; the list's column is centred under it.
    const toolbar = (await page.locator("[data-slot=pad-page-toolbar]").boundingBox())!;
    expect(toolbar.width).toBeGreaterThan(840);
    expect(
      Math.abs(body!.left + body!.right - (2 * toolbar.x + toolbar.width)) / 2,
    ).toBeLessThanOrEqual(2);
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
      // Short enough that Settings can't fit, so there is something to scroll.
      await page.setViewportSize({ width, height: 240 });
      await page.getByRole("heading", { name: "Data" }).waitFor();
      // Beside it on a wide screen, the rail's places scroll on their own too.
      const expected =
        width >= 721 ? ["div.pad-rail-groups", "div.pad-page-body"] : ["div.pad-page-body"];
      await eventually(async () =>
        expect((await scrollers(page)).map((s) => s.name)).toEqual(expected),
      );
      // The page's body, at the reading width: its scrollbar beside the text, not the window's.
      const body = (await scrollers(page)).at(-1);
      if (width === 1280) expect(body!.right - body!.left).toBeLessThanOrEqual(740);
    }, 30_000);
});
