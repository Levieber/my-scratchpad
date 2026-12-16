// New's arrow lists the kind:template notes; picking one makes a note from it, placeholders
// filled, and a note's menu makes or unmakes a template.
import { expect, test } from "bun:test";

import { describeE2E, eventually, useApp } from "@test/e2e/support";

describeE2E("templates", () => {
  const app = useApp();

  test("New from template says how to make one while there are none", async () => {
    const page = await app.open(1280, "/notes");
    await page.getByRole("button", { name: "New from template" }).click();
    await page.getByText("No templates yet.").waitFor();
    await page.getByText(/Tag any note kind:template/).waitFor();
  });

  test("picking a template opens a note with its placeholders filled and no kind:template", async () => {
    await app.api.create({
      title: "Meeting {{date}}",
      body: "Held {{date}} at {{time}}\n{{unknown}}",
      tags: ["kind:template", "meeting"],
    });
    const page = await app.open(1280, "/notes");
    await page.getByRole("button", { name: "New from template" }).click();
    await page.getByRole("menuitem", { name: "Meeting {{date}}" }).click();
    const title = page.getByPlaceholder("Title");
    await eventually(async () =>
      expect(await title.inputValue()).toMatch(/^Meeting \d{4}-\d\d-\d\d$/),
    );
    await eventually(async () =>
      expect(await page.locator("textarea").first().inputValue()).toMatch(
        /^Held \d{4}-\d\d-\d\d at \d\d:\d\d\n\{\{unknown\}\}$/,
      ),
    );
    // Saved as a note of its own, without the role: the template is still the only one listed.
    await page.getByRole("button", { name: "New from template" }).click();
    await page.getByRole("menuitem", { name: "Meeting {{date}}" }).waitFor();
    expect(await page.getByRole("menuitem").count()).toBe(1);
  });

  test("a note's menu makes it a template, and takes it back", async () => {
    const note = await app.api.create({ title: "Retro", body: "- [ ] a" });
    const page = await app.open(1280, "/notes");
    await page.getByText("Retro").first().waitFor();
    await page
      .getByRole("button", { name: /^Options for "Retro"/ })
      .first()
      .click();
    await page.getByRole("menuitem", { name: /Make a template/ }).click();
    await eventually(async () =>
      expect((await app.api.get(note.id)).tags).toContain("kind:template"),
    );
    await page
      .getByRole("button", { name: /^Options for "Retro"/ })
      .first()
      .click();
    await page.getByRole("menuitem", { name: /Stop being a template/ }).click();
    await eventually(async () =>
      expect((await app.api.get(note.id)).tags).not.toContain("kind:template"),
    );
  });
});
