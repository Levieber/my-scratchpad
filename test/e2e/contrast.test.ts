// Contrast, measured as the browser paints it (test/e2e/a11y.ts), on the list, a note and
// Settings, in light and dark: text at least 4.5:1, and a control's edges, the fill or edge that
// shows its state, and the focus ring at least 3:1 (WCAG 1.4.3, 1.4.11).
import { expect } from "bun:test";

import { type Contrast, contrastProblems } from "@test/e2e/a11y";
import { hiddenPages, openSession } from "@test/e2e/steps";
import { describeE2E, test, useApp } from "@test/e2e/support";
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
    test(`in ${scheme}: Home, the list, a note, Agents, Shared, Trash, Settings and public /s/:token`, async () => {
      // Deep enough for the note's breadcrumbs to hide a page in their menu.
      const parent = await app.api.chain([
        `First ${scheme}`,
        `Second ${scheme}`,
        `Third ${scheme}`,
      ]);
      const [note, doomed] = await Promise.all([
        app.api.create({
          title: `Contrast ${scheme}`,
          body: "# Contrast\n\nSome text, a [link](https://example.com), [[Unshared target]].\n\n- [ ] to do\n- [x] done",
          tags: ["contrast", "status:todo", "kind:space", "reference"],
          parent_id: parent.id,
        }),
        app.api.create({ title: `Deleted ${scheme}`, body: "gone" }),
        app.api.saveView({ name: `View ${scheme}`, query: "#contrast" }),
      ]);
      await app.api.update(
        note.id,
        { body: `# Contrast\n\nChanged. [[Unshared target]]\n\n- [ ] to do\n- [x] done` },
        "someone-else",
      );
      await app.api.update(note.id, { tags: ["contrast", "kind:space"] }, "human");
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

      // A chosen tag's chip is filled, its count with it.
      await page.goto("/notes?q=%23contrast");
      await page.locator("[data-slot=pad-chip-toggle][aria-pressed=true]").first().waitFor();
      await check("a chosen tag");

      await page.goto(`/?note=${note.id}`);
      await hiddenPages(page).waitFor();
      await check("note");
      await page.getByRole("tab", { name: "Write" }).click();
      await page.getByLabel("Body").click();
      await page.keyboard.type(`\n[[First ${scheme}`);
      await page.getByRole("listbox", { name: "Link to a note" }).waitFor();
      await check("caret-list");
      // The rings check blurs the textarea (closing the caret list), so open the dialog via the toolbar.
      await page.getByRole("button", { name: "Link to note" }).click();
      await page.getByRole("dialog", { name: "Link to note" }).waitFor();
      await check("note-link-dialog");
      await page.keyboard.press("Escape");
      await page.getByRole("dialog", { name: "Link to note" }).waitFor({ state: "detached" });
      await hiddenPages(page).click();
      await page.getByRole("menuitem", { name: `Second ${scheme}` }).waitFor();
      await check("hidden breadcrumbs");
      await page.keyboard.press("Escape");
      await page.getByRole("menu").waitFor({ state: "detached" });
      await page.getByRole("button", { name: "History", exact: true }).click();
      await page.getByRole("tab", { name: "Read" }).waitFor();
      await check("history");

      await page.goto("/agents");
      await openSession(page, "someone-else");
      await page.getByRole("figure").first().waitFor();
      await check("agents");
      // A revert that leaves something to undo by hand.
      await page
        .getByRole("button", { name: /^Revert Edited/ })
        .first()
        .click();
      await page.getByRole("heading", { name: /^Needs a hand/ }).waitFor();
      await check("needs a hand");

      await page.goto("/shared");
      await page.getByRole("button", { name: `Contrast ${scheme}`, exact: true }).waitFor();
      await check("shared");

      await page.goto("/trash");
      await page.getByText(`Deleted ${scheme}`).waitFor();
      await check("trash");

      await page.goto("/docs/pad-stat");
      await page.getByRole("heading", { name: "Fields" }).waitFor();
      await check("docs");

      await page.goto("/settings");
      await page.getByRole("heading", { name: "About" }).waitFor();
      await check("settings");

      await page.goto(share.path);
      await page.getByRole("heading", { name: "Contrast" }).waitFor();
      await check("public-share");
    }, 40_000);

  for (const scheme of ["light", "dark"] as const)
    test(`in ${scheme}: merge conflict banner and inline blocks in Read and Write views`, async () => {
      const longSide = Array.from({ length: 8 }, (_, i) => `- [ ] Task ${i + 1}`).join("\n");
      const note = await app.api.create(
        {
          title: `Conflicts ${scheme}`,
          body: [
            "Flight lands Thursday at 08:40.",
            "",
            "<<<<<<< your edit",
            "Meet at 10:00 at Rossio.",
            "=======",
            "Meet at 11:30 at Praça do Comércio.",
            ">>>>>>> saved elsewhere (maria)",
            "",
            "Afternoon walk.",
            "",
            "<<<<<<< your edit",
            longSide,
            "=======",
            longSide,
            ">>>>>>> saved elsewhere (maria)",
          ].join("\n"),
        },
        "maria",
      );
      const page = await (await app.context(1280)).newPage();
      await page.emulateMedia({ colorScheme: scheme });
      const check = async (screen: string) =>
        expect({ screen, ...(await measure(page)) }).toEqual({ screen, ...none });

      await page.goto(`/?note=${note.id}`);
      await page.getByRole("region", { name: "Conflict 1 of 2" }).waitFor();
      await check("conflicts-read");

      await page.getByRole("tab", { name: "Write" }).click();
      const first = page.getByRole("region", { name: "Conflict 1 of 2" });
      await first.getByRole("button", { name: "Raw" }).click();
      await first.getByLabel("Raw markdown for conflict 1").waitFor();
      await check("conflicts-write-raw");
    }, 20_000);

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
