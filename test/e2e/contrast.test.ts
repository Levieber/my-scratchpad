// Contrast, measured as the browser paints it (test/e2e/a11y.ts), on the list, a note and
// Settings, in light and dark: text at least 4.5:1, and a control's edges, the fill or edge that
// shows its state, and the focus ring at least 3:1 (WCAG 1.4.3, 1.4.11).
import { expect, test } from "bun:test";

import { type Contrast, contrastProblems } from "@test/e2e/a11y";
import { describeE2E, useApp } from "@test/e2e/support";
import type { Page } from "playwright-core";

const KINDS: Contrast[] = ["text", "edges", "states", "rings"];

const measure = async (page: Page) => {
  // Keyboard focus, as the rings are measured on what a key would focus.
  await page.keyboard.press("Shift");
  const found: Record<string, string[]> = {};
  for (const kind of KINDS) found[kind] = await contrastProblems(page, kind);
  return found;
};

const none = Object.fromEntries(KINDS.map((k) => [k, []]));

describeE2E("contrast", () => {
  const app = useApp();

  for (const scheme of ["light", "dark"] as const)
    test(`in ${scheme}: Home, the list, a note, Shared, Trash, Settings and public /s/:token`, async () => {
      const [note, doomed] = await Promise.all([
        app.api.create({
          title: `Contrast ${scheme}`,
          body: "# Contrast\n\nSome text, a [link](https://example.com), [[Unshared target]].\n\n- [ ] to do\n- [x] done",
          tags: ["contrast", "status:todo", "space", "reference"],
        }),
        app.api.create({ title: `Deleted ${scheme}`, body: "gone" }),
        app.api.saveView({ name: `View ${scheme}`, query: "#contrast" }),
      ]);
      await app.api.update(
        note.id,
        { body: `# Contrast\n\nChanged. [[Unshared target]]\n\n- [ ] to do\n- [x] done` },
        "someone-else",
      );
      const { share } = await app.api.share(note.id);
      await fetch(new URL(`/api/notes/${doomed.id}`, app.server.url), {
        method: "DELETE",
        headers: { "x-pad-author": "claude" },
      });
      const page = await (await app.context(1280)).newPage();
      await page.emulateMedia({ colorScheme: scheme });
      const check = async (screen: string) =>
        expect({ screen, ...(await measure(page)) }).toEqual({ screen, ...none });

      await page.goto("/");
      await page.getByRole("heading", { level: 1, name: "Home" }).waitFor();
      await page.getByRole("link", { name: `Contrast ${scheme}` }).waitFor();
      await check("home");

      await page.goto("/notes");
      await page.getByRole("navigation", { name: "Notes" }).waitFor();
      await check("list");
      // A search, with what it adds (the header's Save view; a board's Columns).
      await page.goto("/?q=Contrast&layout=board");
      await page.getByRole("button", { name: "Save view" }).waitFor();
      await check("search");

      await page.goto(`/?note=${note.id}`);
      await page.getByPlaceholder("Title").waitFor();
      await check("note");
      await page.getByRole("button", { name: "History", exact: true }).click();
      await page.getByRole("tab", { name: "Read" }).waitFor();
      await check("history");

      // A note deep enough for its breadcrumbs to hide pages, in their menu.
      let parent = note.id;
      for (const title of ["Second", "Third", "Fourth"])
        parent = (await app.api.create({ title: `${title} ${scheme}`, parent_id: parent })).id;
      await page.goto(`/?note=${parent}`);
      await page.getByRole("button", { name: "Hidden pages in path" }).waitFor();
      await check("breadcrumbs");
      await page.getByRole("button", { name: "Hidden pages in path" }).click();
      await page.getByRole("menuitem", { name: `Second ${scheme}` }).waitFor();
      await check("hidden breadcrumbs");

      await page.goto("/shared");
      await page.getByRole("button", { name: `Contrast ${scheme}`, exact: true }).waitFor();
      await check("shared");

      await page.goto("/trash");
      await page.getByText(`Deleted ${scheme}`).waitFor();
      await check("trash");

      await page.goto("/settings");
      await page.getByRole("heading", { name: "Data" }).waitFor();
      await check("settings");

      await page.goto(share.path);
      await page.getByRole("heading", { name: "Contrast" }).waitFor();
      await check("public-share");
    }, 40_000);

  test("focus-ring check catches a low-contrast transitioning ring without waiting out its transition", async () => {
    const page = await (await app.context(600)).newPage();
    await page.setContent(`
      <style>
        body { background: #ffffff; }
        button { border: none; outline: none; box-shadow: 0 0 0 0px transparent; transition: box-shadow 500ms; }
        .good:focus-visible { box-shadow: 0 0 0 3px #111111; }
        .bad:focus-visible { box-shadow: 0 0 0 3px #e5e5e5; }
      </style>
      <button class="good">Good</button>
      <button class="bad">Bad</button>
    `);
    await page.keyboard.press("Shift");
    const problems = await contrastProblems(page, "rings");
    expect(problems).toEqual(['focus ring of button "Bad" is 1.26:1']);
  });
});
