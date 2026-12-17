// Undo in the Write view takes back what a key or a toolbar button did, as it does what was typed.
import { expect } from "bun:test";

import { describeE2E, eventually, openNote, test, useApp } from "@test/e2e/support";

describeE2E("editor undo", () => {
  const app = useApp();

  test("takes back Tab, Enter and a toolbar button, one at a time", async () => {
    const note = await app.api.create({ title: "Undo", body: "- one" });
    const page = await app.open(1280);
    await openNote(page, "Undo");
    await page.getByRole("tab", { name: "Write" }).click();
    const field = page.getByLabel("Body");
    await field.click();
    await page.keyboard.press("Control+End");

    const expectBody = (body: string) =>
      eventually(async () => expect(await field.inputValue()).toBe(body));
    const undo = () => page.keyboard.press("ControlOrMeta+z");

    await page.keyboard.press("Enter");
    await page.keyboard.type("two");
    await page.keyboard.press("Tab");
    await page.getByRole("button", { name: "Checklist" }).click();
    await expectBody("- one\n  - [ ] two");

    await undo();
    await expectBody("- one\n  - two");
    await undo();
    await expectBody("- one\n- two");
    await page.keyboard.press("ControlOrMeta+Shift+z");
    await expectBody("- one\n  - two");
    // What undo brought back is what is saved.
    await eventually(async () => expect((await app.api.get(note.id)).body).toBe("- one\n  - two"));
  });

  test("saves an edit where the browser fires no input event for it", async () => {
    const note = await app.api.create({ title: "Quiet", body: "- one" });
    const page = await app.open(1280);
    await openNote(page, "Quiet");
    await page.getByRole("tab", { name: "Write" }).click();
    await page.getByLabel("Body").click();
    await page.keyboard.press("Control+End");
    // MDN: `execCommand` may or may not fire `input`, depending on the browser.
    await page.evaluate(() =>
      window.addEventListener("input", (e) => e.stopImmediatePropagation(), true),
    );

    await page.keyboard.press("Tab");

    await eventually(async () => expect((await app.api.get(note.id)).body).toBe("  - one"));
  });
});
