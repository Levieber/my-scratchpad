// The design layer's DOM contract in the real browser: every part uses a pad- data-slot (no
// library slot names), and state shows through the app's one attribute vocabulary.
import { expect } from "bun:test";

import { describeE2E, eventually, openNote, row, test, useApp } from "@test/e2e/support";

describeE2E("design layer DOM contract", () => {
  const app = useApp();

  test("live controls emit only pad- slots and the app's state vocabulary", async () => {
    await app.api.create({
      title: "Contract note",
      body: "- [x] Done\n- [ ] Todo",
      tags: ["contract", "status:todo"],
    });
    // The list, then the note: a note takes the canvas, without the list beside it.
    const page = await app.open(1280, "/?q=%23contract");

    // Open a note menu to verify data-open on both the trigger and popup, and data-highlighted.
    const trigger = row(page, "Contract note").getByRole("button", {
      name: 'Options for "Contract note"',
    });
    await trigger.click();
    const menu = page.getByRole("menu");
    await menu.waitFor();
    await page.keyboard.press("ArrowDown");
    // Pressed before focus reached the menu, the key is held until it does (lib/held-keys.ts).
    await page.locator("[data-slot=pad-menu-item][data-highlighted]").waitFor();

    const check = await page.evaluate(() => {
      const slots = [...document.querySelectorAll("[data-slot]")].map(
        (el) => el.getAttribute("data-slot") ?? "",
      );
      return {
        slotCount: slots.length,
        foreignSlots: slots.filter((s) => !s.startsWith("pad-")),
        triggerOpen: document.querySelector("[data-slot=pad-menu-trigger][data-open]") !== null,
        menuOpen: document.querySelector("[data-slot=pad-menu-content][data-open]") !== null,
        highlighted: document.querySelector("[data-slot=pad-menu-item][data-highlighted]") !== null,
        radioChecked: document.querySelector("[data-slot=pad-segment][data-checked]") !== null,
      };
    });

    expect(check.slotCount).toBeGreaterThan(10);
    expect(check.foreignSlots).toEqual([]);
    expect(check.triggerOpen).toBe(true);
    expect(check.menuOpen).toBe(true);
    expect(check.highlighted).toBe(true);
    expect(check.radioChecked).toBe(true);

    // The note, on its own canvas: its ticked box and its Read / Write tabs.
    await page.keyboard.press("Escape");
    await openNote(page, "Contract note");
    await page.getByPlaceholder("Title").waitFor();
    await page.locator("[data-slot=pad-checkbox][data-checked]").waitFor();
    await page.locator("[data-slot=pad-tabs][data-orientation=horizontal]").waitFor();

    // Pin the note from the toolbar to verify data-pressed on Toggle.
    const pin = page.getByRole("button", { name: "Pin", exact: true });
    await pin.click();
    await eventually(async () => expect(await pin.getAttribute("data-pressed")).not.toBeNull());
  });

  for (const width of [320, 1280])
    test(`at ${width} px Settings is a Page: its header, its sections, one column lined up`, async () => {
      const page = await app.open(width, "/settings");
      await page.getByRole("heading", { name: "Data" }).waitFor();
      const shape = await page.evaluate(() => {
        const box = (el: Element | null | undefined) => el?.getBoundingClientRect();
        const root = document.querySelector("main[data-slot=pad-page]");
        const title = root?.querySelector("[data-slot=pad-page-header] h1");
        const leading = root?.querySelector("[data-slot=pad-page-header] button");
        const sections = [...(root?.querySelectorAll("[data-slot=pad-page-section]") ?? [])];
        return {
          title: title?.textContent,
          focused: document.activeElement === title,
          documentTitle: document.title,
          sections: sections.map((s) => s.querySelector("h2")?.textContent),
          labels: sections.map((s) => getComputedStyle(s.querySelector("h2")!).textTransform),
          leadingLeft: Math.round(box(leading)!.left),
          titleLeft: Math.round(box(title)!.left),
          sectionLeft: Math.round(box(sections[0])!.left),
          bodyWidth: Math.round(box(root?.querySelector("[data-slot=pad-page-body]"))!.width),
        };
      });
      expect(shape).toMatchObject({
        title: "Settings",
        focused: true,
        // Shared and Trash are their own pages, /shared and /trash.
        // Without a token the devices section is there, to warn that there is none.
        sections: ["Appearance", "Dates", "Language", "Signed-in devices", "Data", "About"],
        labels: ["uppercase", "uppercase", "uppercase", "uppercase", "uppercase", "uppercase"],
      });
      expect(shape.documentTitle).toStartWith("Settings · ");
      // Header's leading controls line up with the sections' column edge.
      expect(Math.abs(shape.leadingLeft - shape.sectionLeft)).toBeLessThanOrEqual(2);
      expect(shape.titleLeft).toBeGreaterThan(shape.sectionLeft);
      if (width === 1280) expect(shape.bodyWidth).toBeGreaterThan(900);
      await page
        .getByRole("region", { name: "About" })
        .getByRole("link", { name: /OpenAPI/ })
        .waitFor();
    }, 30_000);

  for (const [path, heading] of [
    ["/", "Home"],
    ["/agents", "Agents"],
    ["/shared", "Shared"],
    ["/trash", "Trash"],
    ["/settings", "Settings"],
  ] as const)
    test(`${heading} (${path}) is a wide Page filling the canvas beside the rail at 1280 and 2560 px`, async () => {
      const page = await app.open(1280, path);
      await page.getByRole("heading", { level: 1, name: heading }).waitFor();
      const measure = () =>
        page.evaluate(() => {
          const main = document.querySelector("main[data-slot=pad-page]")!.getBoundingClientRect();
          const body = document.querySelector("[data-slot=pad-page-body]")!.getBoundingClientRect();
          const h1 = document.querySelector("[data-slot=pad-page-header] h1");
          return {
            focused: document.activeElement === h1,
            documentTitle: document.title,
            mainWidth: Math.round(main.width),
            bodyWidth: Math.round(body.width),
            leftDiff: Math.abs(Math.round(body.left - main.left)),
          };
        });
      const laptop = await measure();
      expect(laptop.focused).toBe(true);
      expect(laptop.documentTitle).toStartWith(`${heading} · `);
      expect(laptop.bodyWidth).toBeGreaterThan(900);
      expect(laptop.leftDiff).toBeLessThanOrEqual(1);

      await page.setViewportSize({ width: 2560, height: 1440 });
      const monitor = await measure();
      expect(monitor.bodyWidth).toBeGreaterThan(2000);
      expect(monitor.leftDiff).toBeLessThanOrEqual(1);
    }, 30_000);
});
