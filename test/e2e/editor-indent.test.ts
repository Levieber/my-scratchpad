// Indenting in the Write view with a real keyboard: Tab and Shift+Tab on list lines and over several
// lines, Mod+] and Mod+[ anywhere, and Tab still moving focus on plain prose.
import { expect } from "bun:test";

import { describeE2E, eventually, openNote, test, useApp } from "@test/e2e/support";
import type { Page } from "playwright-core";

describeE2E("editor indent", () => {
  const app = useApp();

  const write = async (title: string, body: string) => {
    const note = await app.api.create({ title, body });
    const page = await app.open(1280);
    await openNote(page, title);
    await page.getByRole("tab", { name: "Write" }).click();
    const field = page.getByLabel("Body");
    await field.click();
    return { note, page, field };
  };

  /** Puts the cursor, or a selection, where `from` and `to` are in the textarea. */
  const select = (page: Page, from: string, to = from) =>
    page.getByLabel("Body").evaluate(
      (el, [a, b]) => {
        const area = el as HTMLTextAreaElement;
        const start = area.value.indexOf(a!) + a!.length;
        area.focus();
        area.setSelectionRange(start, a === b ? start : area.value.indexOf(b!) + b!.length);
      },
      [from, to],
    );

  const focusedBody = (page: Page) =>
    page.getByLabel("Body").evaluate((el) => el === document.activeElement);

  test("Tab and Shift+Tab move list items, one line or many, and Read draws them nested", async () => {
    const { note, page, field } = await write("Lists", "- one\n- two\n- [ ] three");

    await select(page, "- tw");
    await page.keyboard.press("Tab");
    expect(await field.inputValue()).toBe("- one\n  - two\n- [ ] three");
    // The cursor stayed on its character.
    await page.keyboard.type("_");
    expect(await field.inputValue()).toBe("- one\n  - tw_o\n- [ ] three");
    await page.keyboard.press("Backspace");

    await select(page, "- tw", "thr");
    await page.keyboard.press("Tab");
    expect(await field.inputValue()).toBe("- one\n    - two\n  - [ ] three");
    await page.keyboard.press("Shift+Tab");
    expect(await field.inputValue()).toBe("- one\n  - two\n- [ ] three");
    expect(await focusedBody(page)).toBe(true);

    await eventually(async () =>
      expect((await app.api.get(note.id)).body).toBe("- one\n  - two\n- [ ] three"),
    );
    await page.getByRole("tab", { name: "Read" }).click();
    await eventually(async () => expect(await page.locator("li li").count()).toBe(1));
  });

  test("a numbered item nests under the one above, and Read draws it so", async () => {
    const { note, page, field } = await write("Steps", "1. one\n2. two");

    await select(page, "2. tw");
    await page.keyboard.press("Tab");
    expect(await field.inputValue()).toBe("1. one\n   1. two");
    await eventually(async () =>
      expect((await app.api.get(note.id)).body).toBe("1. one\n   1. two"),
    );
    await page.getByRole("tab", { name: "Read" }).click();
    await eventually(async () => expect(await page.locator("ol ol li").count()).toBe(1));
  });

  test("Mod+] and Mod+[ move any line; Tab on plain prose moves focus on", async () => {
    const { page, field } = await write("Prose", "plain\nmore");

    await select(page, "pla");
    await page.keyboard.press("ControlOrMeta+]");
    expect(await field.inputValue()).toBe("  plain\nmore");
    await page.keyboard.press("ControlOrMeta+[");
    expect(await field.inputValue()).toBe("plain\nmore");

    await page.keyboard.press("Tab");
    expect(await focusedBody(page)).toBe(false);
    await select(page, "pla");
    await page.keyboard.press("Shift+Tab");
    expect(await focusedBody(page)).toBe(false);
    expect(await field.inputValue()).toBe("plain\nmore");
  });

  test("Escape, then Tab or Shift+Tab, leaves a list line", async () => {
    const { page, field } = await write("Leave", "- one");

    for (const key of ["Tab", "Shift+Tab"]) {
      await select(page, "- one");
      await page.keyboard.press("Escape");
      await page.keyboard.press(key);
      expect(await focusedBody(page)).toBe(false);
      expect(await field.inputValue()).toBe("- one");
    }

    // Any other key, and Tab indents again.
    await select(page, "- one");
    await page.keyboard.press("Escape");
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("Tab");
    expect(await field.inputValue()).toBe("  - one");
    expect(await focusedBody(page)).toBe(true);
  });

  test("Shift+Tab doesn't pick a suggestion, and a dismissed one stays so after Tab", async () => {
    await app.api.create({ title: "Milestones" });
    const { page, field } = await write("Dismissed", "- see ");

    await page.keyboard.press("Control+End");
    await page.keyboard.type("[[Mile");
    await page.getByRole("option", { name: /Milestones/ }).waitFor();
    await page.keyboard.press("Shift+Tab");
    expect(await field.inputValue()).toBe("- see [[Mile");

    await page.keyboard.press("Escape");
    await page.keyboard.press("Tab");
    expect(await field.inputValue()).toBe("  - see [[Mile");
    await page.keyboard.press("Tab");
    expect(await field.inputValue()).toBe("    - see [[Mile");
  });

  test("Tab in a code fence moves focus on, and leaves the code alone", async () => {
    const { page, field } = await write("Code", "```\n- a\n```");

    await select(page, "- a");
    await page.keyboard.press("Tab");

    expect(await focusedBody(page)).toBe(false);
    expect(await field.inputValue()).toBe("```\n- a\n```");
  });

  test("Tab still picks the link suggested after [[", async () => {
    await app.api.create({ title: "Roadmap" });
    const { page, field } = await write("Links", "- see ");

    await page.keyboard.press("Control+End");
    await page.keyboard.type("[[Road");
    await page.getByRole("option", { name: /Roadmap/ }).waitFor();
    await page.keyboard.press("Tab");

    await eventually(async () =>
      expect(await field.inputValue()).toMatch(/^- see \[\[[\w-]+\|Roadmap\]\]$/),
    );
  });
});
