// The rules a phone and its owner's settings need, measured on the rendered page rather than
// approximated from the CSS (test/shared/ui/styles.test.ts holds what the CSS alone can prove).
import { expect } from "bun:test";

import { openSession } from "@test/e2e/steps";
import {
  describeE2E,
  eventually,
  focused,
  openNote,
  saveViewDialog,
  test,
  useApp,
  violations,
} from "@test/e2e/support";

const WIDTHS = [320, 390, 1280];

describeE2E("layout", () => {
  const app = useApp();

  for (const width of WIDTHS)
    test(`at ${width} px: no sideways scroll, 24 px targets, 16 px fields`, async () => {
      const created = await app.api.create({
        title: `A long title that has to wrap somewhere on a phone ${width}`,
        body: "- [ ] one\n- [x] two",
        tags: ["layout", "a-rather-long-tag-name", "kind:space", "reference"],
      });
      const deleted = await app.api.create({
        title: `Deleted long title on phone ${width}`,
        body: "x",
      });
      await app.api.share(created.id);
      await fetch(new URL(`/api/notes/${deleted.id}`, app.server.url), { method: "DELETE" });
      const page = await app.open(width);
      const screens: Record<string, string[]> = {};
      screens["list"] = await violations(page);

      await page.getByRole("combobox", { name: "Search" }).fill("long title");
      await saveViewDialog(page);
      screens["naming a view"] = await violations(page);
      // Each next step at once, as a person's next press: what was open closes without fading out.
      await page.keyboard.press("Escape");
      await page.getByRole("combobox", { name: "Search" }).fill("");

      await page
        .getByRole("button", { name: /^Options for/ })
        .first()
        .click();
      await page.getByRole("menu").waitFor();
      screens["menu"] = await violations(page);
      await page.keyboard.press("Escape");

      await openNote(page, `A long title that has to wrap somewhere on a phone ${width}`);
      await page.getByPlaceholder("Title").waitFor();
      screens["editor"] = await violations(page);

      // On a phone the editor's actions are in one menu, so the title keeps the row.
      const action = async (name: string) => {
        if (width >= 721) {
          await page.getByRole("button", { name, exact: true }).click();
          return;
        }
        await page.getByRole("button", { name: "More actions" }).click();
        await page.getByRole("menu").getByText(name, { exact: true }).click();
      };
      if (width < 721) {
        await page.getByRole("button", { name: "More actions" }).click();
        await page.getByRole("menu").waitFor();
        screens["editor menu"] = await violations(page);
        await page.keyboard.press("Escape");
      }

      await action("Delete");
      await page.getByRole("alertdialog").waitFor();
      screens["delete dialog"] = await violations(page);
      await page.getByRole("button", { name: "Cancel" }).click();

      await action("History");
      await page.getByRole("region", { name: "History" }).waitFor();
      screens["history"] = await violations(page);
      await page.getByRole("tab", { name: "Read" }).click();
      await page
        .getByRole("article", { name: "This version" })
        .getByRole("checkbox")
        .first()
        .waitFor();
      screens["history read"] = await violations(page);
      await page.getByRole("tab", { name: "Changes" }).click();
      await page.getByRole("article", { name: "Changes in this version" }).waitFor();
      screens["history changes"] = await violations(page);

      await page.goto("/");
      await page.getByRole("heading", { level: 1, name: "Home" }).waitFor();
      screens["home"] = await violations(page);

      await page.goto("/agents");
      await openSession(page, "agent");
      screens["agents"] = await violations(page);

      await page.goto("/shared");
      await page.getByRole("heading", { level: 1, name: "Shared" }).waitFor();
      screens["shared"] = await violations(page);

      await page.goto("/trash");
      await page.getByRole("heading", { level: 1, name: "Trash" }).waitFor();
      screens["trash"] = await violations(page);

      await page.goto("/settings");
      await page.getByRole("heading", { name: "Settings" }).waitFor();
      await page.getByRole("heading", { name: "About" }).waitFor();
      screens["settings"] = await violations(page);

      expect(screens).toEqual({
        list: [],
        "naming a view": [],
        menu: [],
        editor: [],
        ...(width < 721 && { "editor menu": [] }),
        "delete dialog": [],
        history: [],
        "history read": [],
        "history changes": [],
        home: [],
        agents: [],
        shared: [],
        trash: [],
        settings: [],
      });
      // Every screen of the app, one after the other: past the default 5 s on a CI runner.
    }, 20_000);

  test("a title too long for the header ends in a way that says there is more", async () => {
    const title = "Everything to pack, book and check before the long trip north";
    await app.api.create({ title });
    const page = await app.open(320);
    await openNote(page, title);
    const field = page.getByPlaceholder("Title");
    expect(await field.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
    expect(await field.evaluate((el) => getComputedStyle(el).textOverflow)).toBe("ellipsis");
  });

  test("on a phone the title keeps the toolbar's one row, and the actions work from its menu", async () => {
    const note = await app.api.create({ title: "Toolbar on a phone" });
    const page = await app.open(320, `/?note=${note.id}`);
    const title = page.getByPlaceholder("Title");
    const back = page.getByRole("button", { name: "Back to list" });
    const more = page.getByRole("button", { name: "More actions" });
    // One row: their middles line up, give or take a pixel or two of the input's own height.
    const middle = async (l: typeof title) => {
      const box = (await l.boundingBox())!;
      return box.y + box.height / 2;
    };
    for (const control of [title, more])
      expect(Math.abs((await middle(control)) - (await middle(back)))).toBeLessThan(4);
    expect((await title.boundingBox())!.width).toBeGreaterThan(150);
    for (const name of ["Pin", "History", "Delete"])
      expect(await page.getByRole("button", { name, exact: true }).count()).toBe(0);

    await more.click();
    // Each tap right after the last: the menu closes at once, with nothing left to take the tap.
    await page.getByRole("menuitem", { name: "Pin" }).click();
    await more.click();
    await page.getByRole("menuitem", { name: "Unpin" }).waitFor();
    // Every action, and none for a tag: `reference` is written in Tags like any other.
    expect(await page.getByRole("menu").locator("[role^=menuitem]").allTextContents()).toEqual([
      "Unpin",
      "Share…",
      "History",
      "Delete",
    ]);
  }, 20_000);

  test("keyboard only: from the list to the editor, then delete the note", async () => {
    const note = await app.api.create({ body: "keyboard only" });
    const page = await app.open();
    /** Tabs forward until the focused element's name passes `match`. */
    const tabTo = async (match: (name: string) => boolean) => {
      for (let i = 0; i < 60; i++) {
        await page.keyboard.press("Tab");
        if (match((await focused(page)).name)) return;
      }
      throw new Error("never reached by Tab");
    };

    // Before the list is there, Tab only goes round the controls about it.
    await page.getByRole("navigation", { name: "Notes" }).getByText("keyboard only").waitFor();
    await tabTo((name) => name.startsWith("keyboard only"));
    await page.keyboard.press("Enter");
    await page.getByPlaceholder("Title").waitFor();
    // An existing note opens in Read.
    await page.getByRole("tabpanel").getByText("keyboard only").waitFor();

    await tabTo((name) => name === "Delete");
    await page.keyboard.press("Enter");
    // A dialog of the page (not the browser's confirm): focus moves into it and stays there.
    const dialog = page.getByRole("alertdialog");
    await dialog.waitFor();
    // Focus moves into the dialog a frame after it appears, so wait for it rather than sample once.
    await eventually(async () =>
      expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true),
    );
    await tabTo((name) => name === "Delete");
    expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
    await page.keyboard.press("Enter");
    await page.getByPlaceholder("Title").waitFor({ state: "detached" });
    await eventually(() => expect(app.api.get(note.id)).rejects.toThrow(/404/));
  });

  test("merge conflict banner and cards fit without sideways scroll from 320 px to 2560 px", async () => {
    const note = await app.api.create(
      {
        title: "Portugal 2026",
        body: [
          "Flight lands Thursday at 08:40.",
          "",
          "<<<<<<< your edit",
          "Meet at 10:00 at Rossio station café.",
          "=======",
          "Meet at 11:30 near Praça do Comércio.",
          ">>>>>>> saved elsewhere (maria)",
          "",
          "Afternoon walk through Alfama.",
          "",
          "<<<<<<< your edit",
          "Dinner at 20:00.",
          "=======",
          "Dinner at 21:00.",
          ">>>>>>> saved elsewhere (maria)",
        ].join("\n"),
      },
      "maria",
    );
    for (const width of [320, 390, 1280, 2560]) {
      const page = await app.open(width, `/?note=${note.id}`);
      await page.getByRole("region", { name: "Conflict 1 of 2" }).waitFor();
      expect({ width, mode: "read", issues: await violations(page) }).toEqual({
        width,
        mode: "read",
        issues: [],
      });
      await page.getByRole("tab", { name: "Write" }).click();
      await page
        .getByRole("region", { name: "Conflict 1 of 2" })
        .getByRole("button", { name: "Raw" })
        .click();
      await page.getByLabel("Raw markdown for conflict 1").waitFor();
      expect({ width, mode: "write", issues: await violations(page) }).toEqual({
        width,
        mode: "write",
        issues: [],
      });
    }
  }, 30_000);

  test("single-line buttons and toggles center their label vertically", async () => {
    const note = await app.api.create(
      {
        title: "Button alignment",
        body: "<<<<<<< your edit\nMine\n=======\nTheirs\n>>>>>>> saved elsewhere (maria)",
      },
      "maria",
    );
    const page = await app.open(1280, `/?note=${note.id}`);
    await page.getByRole("region", { name: "Conflict 1 of 1" }).waitFor();
    const off = await page.evaluate(() => {
      const issues: string[] = [];
      for (const el of document.querySelectorAll<HTMLElement>(
        '[data-slot="pad-button"], [data-slot="pad-toggle"]',
      )) {
        const box = el.getBoundingClientRect();
        if (box.width === 0 || box.height === 0) continue;
        const textNode = [...el.childNodes].find(
          (n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim(),
        );
        if (!textNode) continue;
        const range = document.createRange();
        range.selectNodeContents(textNode);
        const tr = range.getBoundingClientRect();
        const delta = Math.abs((tr.top + tr.bottom) / 2 - (box.top + box.bottom) / 2);
        if (delta > 0.5)
          issues.push(`${textNode.textContent?.trim()}: center off by ${delta.toFixed(2)}px`);
      }
      return issues;
    });
    expect(off).toEqual([]);
  });
});
