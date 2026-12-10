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
      // Short enough that Settings and the rail's places both scroll, the utility links among
      // them, while fitting the rail's header and footer.
      await page.setViewportSize({ width, height: 360 });
      await page.getByRole("heading", { name: "Data" }).waitFor();
      // Beside it on a wide screen, the rail's places scroll on their own too.
      const expected =
        width >= 721 ? ["div.pad-rail-groups", "div.pad-page-body"] : ["div.pad-page-body"];
      await eventually(async () =>
        expect((await scrollers(page)).map((s) => s.name)).toEqual(expected),
      );
      // The page's body fills the full canvas beside the rail (`wide`).
      const body = (await scrollers(page)).at(-1);
      if (width === 1280) expect(body!.right - body!.left).toBeGreaterThan(900);
    }, 30_000);

  test("the rail's utility links scroll with its places, between a header and a footer that don't", async () => {
    await seed();
    const page = await app.open(1280);
    await page.setViewportSize({ width: 1280, height: 320 });
    const settings = rail(page).getByRole("link", { name: "Settings", exact: true });
    await settings.waitFor();
    const parts = await settings.evaluate((el) => {
      const aside = el.closest("aside")!;
      const places = aside.querySelector<HTMLElement>("[data-slot=pad-rail-groups]")!;
      places.scrollTo(0, places.scrollHeight);
      const sides = places.getBoundingClientRect();
      return {
        inside: places.contains(el),
        reached: el.getBoundingClientRect().bottom <= sides.bottom,
        header: places.contains(aside.querySelector("input")),
        footer: places.contains(aside.querySelector("footer")),
      };
    });
    expect(parts).toEqual({ inside: true, reached: true, header: false, footer: false });
  });

  for (const path of ["/shared", "/trash"] as const)
    test(`at 1280 px ${path} scrolls in its full-canvas column beside the rail`, async () => {
      await seed();
      const page = await app.open(1280, path);
      await page.setViewportSize({ width: 1280, height: 360 });
      await page.locator("[data-slot=pad-page-section]").first().waitFor();
      // Ensure enough content to overflow the body even when empty.
      await page.setViewportSize({ width: 1280, height: 320 });
      await eventually(async () =>
        expect((await scrollers(page)).map((s) => s.name)).toContain("div.pad-rail-groups"),
      );
      expect((await scrollers(page)).map((s) => s.name)).not.toContain("html");
      const body = (await page.locator("[data-slot=pad-page-body]").boundingBox())!;
      expect(body.x).toBeGreaterThanOrEqual(248);
      expect(body.width).toBeGreaterThan(900);
    }, 30_000);
});
