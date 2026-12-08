// The design layer's DOM contract in the real browser: every part uses a pad- data-slot (no
// library slot names), and state shows through the app's one attribute vocabulary.
import { expect, test } from "bun:test";

import { describeE2E, eventually, openNote, row, useApp } from "@test/e2e/support";

describeE2E("design layer DOM contract", () => {
  const app = useApp();

  test("live controls emit only pad- slots and the app's state vocabulary", async () => {
    const note = await app.api.create({
      title: "Contract note",
      body: "- [x] Done\n- [ ] Todo",
      tags: ["contract", "status:todo"],
    });
    const page = await app.open(1280, `/?note=${note.id}`);
    await page.getByPlaceholder("Title").waitFor();

    // Open a note menu to verify data-open on both the trigger and popup, and data-highlighted.
    const trigger = row(page, "Contract note").getByRole("button", {
      name: 'Options for "Contract note"',
    });
    await trigger.click();
    const menu = page.getByRole("menu");
    await menu.waitFor();
    await page.keyboard.press("ArrowDown");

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
        checked: document.querySelector("[data-slot=pad-checkbox][data-checked]") !== null,
        radioChecked: document.querySelector("[data-slot=pad-chip-radio][data-checked]") !== null,
        orientation:
          document.querySelector("[data-slot=pad-tabs][data-orientation=horizontal]") !== null,
      };
    });

    expect(check.slotCount).toBeGreaterThan(10);
    expect(check.foreignSlots).toEqual([]);
    expect(check.triggerOpen).toBe(true);
    expect(check.menuOpen).toBe(true);
    expect(check.highlighted).toBe(true);
    expect(check.checked).toBe(true);
    expect(check.radioChecked).toBe(true);
    expect(check.orientation).toBe(true);

    // Pin the note from the toolbar to verify data-pressed on Toggle.
    await page.keyboard.press("Escape");
    await openNote(page, "Contract note");
    const pin = page.getByRole("button", { name: "Pin", exact: true });
    await pin.click();
    await eventually(async () => expect(await pin.getAttribute("data-pressed")).not.toBeNull());
  });
});
