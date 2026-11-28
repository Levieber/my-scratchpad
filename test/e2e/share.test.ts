// Share links in a real browser: the owner makes one from a note's menu, and a visitor with no
// token reads the note on its own page, embedded views listing only what is shared too.
import { expect, test } from "bun:test";

import { describeE2E, eventually, openNote, useApp, violations } from "@test/e2e/support";

import type { ShareResult } from "@/shared/domain";

const block = (lines: string) => "```pad-view\n" + lines + "\n```";

describeE2E("share links", () => {
  const app = useApp();

  const share = async (id: string, embeds = false) => {
    const res = await fetch(new URL(`/api/notes/${id}/share`, app.server.url), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ embeds }),
    });
    return (await res.json()) as ShareResult;
  };

  test("a visitor reads the note, with its shared embeds as links, and nothing of the app", async () => {
    const recipe = await app.api.create({
      title: "Lemon cake",
      body: "# Lemon cake\nZest.",
      tags: ["bake"],
    });
    await app.api.create({ title: "Secret bread", body: "# Secret bread", tags: ["bake"] });
    const book = await app.api.create({
      title: "Baking",
      body: `# Baking\n\n- [x] Buy flour\n\n${block("query: #bake")}\n\n${block("query: #nothing-here")}`,
      tags: ["private"],
    });
    const { share: s } = await share(book.id);
    await share(recipe.id);

    const visitor = await (await app.context(390)).newPage();
    const failures: string[] = [];
    visitor.on("console", (m) => m.type() === "error" && failures.push(m.text()));
    await visitor.goto(s.path);
    await visitor.getByRole("heading", { name: "Baking" }).waitFor();
    expect(await visitor.getByText("private").count()).toBe(0);
    expect(await visitor.getByRole("dialog").count()).toBe(0);
    expect(await visitor.getByRole("checkbox", { name: "Buy flour" }).isDisabled()).toBe(true);

    const shown = visitor.getByRole("region", { name: "Embedded view: #bake" });
    await shown.getByRole("link", { name: "Lemon cake" }).waitFor();
    expect(await shown.getByText("Secret bread").count()).toBe(0);
    await visitor
      .getByRole("region", { name: "Embedded view: #nothing-here" })
      .getByText("This view's notes aren't shared.")
      .waitFor();
    expect(await violations(visitor)).toEqual([]);
    expect(await visitor.evaluate(() => document.querySelector('link[rel="manifest"]'))).toBeNull();

    await shown.getByRole("link", { name: "Lemon cake" }).click();
    await visitor.getByRole("heading", { name: "Lemon cake" }).waitFor();
    expect(failures).toEqual([]);
  }, 25_000);

  test("a link to a shared note leads to its page; one to a note that isn't shared is text, and said once", async () => {
    const packing = await app.api.create({ title: "Packing list", body: "# Packing list\nSocks." });
    await app.api.create({ title: "Hotel booking", body: "# Hotel booking" });
    const trip = await app.api.create({
      title: "Lisbon",
      body: "# Lisbon\nCheck [[Packing list]] and [[Hotel booking|the hotel]].",
    });
    await share(packing.id);
    const { share: s } = await share(trip.id);

    const visitor = await (await app.context(390)).newPage();
    await visitor.goto(s.path);
    await visitor.getByRole("heading", { name: "Lisbon" }).waitFor();
    expect(await visitor.getByRole("link", { name: "the hotel" }).count()).toBe(0);
    await visitor.getByText("the hotel (not shared)").waitFor();
    await visitor.getByText("Ask whoever sent you this link to share them too.").waitFor();
    expect(await violations(visitor)).toEqual([]);

    await visitor.getByRole("link", { name: "Packing list" }).click();
    await visitor.getByText("Socks.").waitFor();
    // Everything on this page is shared: nothing to ask for.
    expect(await visitor.getByText("Ask whoever sent you this link").count()).toBe(0);
  }, 25_000);

  test("a link cut short says it doesn't work, rather than asking a visitor for a token", async () => {
    const { share: s } = await share((await app.api.create({ title: "Cut short" })).id);
    const visitor = await (await app.context(390)).newPage();
    await visitor.goto(s.path.slice(0, -5));
    await visitor.getByRole("heading", { name: "This link doesn't work" }).waitFor();
    expect(await visitor.getByRole("dialog").count()).toBe(0);
  });

  test("a revoked link says it doesn't work", async () => {
    const note = await app.api.create({ title: "Short lived", body: "# Short lived" });
    const { share: s } = await share(note.id);
    await fetch(new URL(`/api/notes/${note.id}/share`, app.server.url), { method: "DELETE" });
    const visitor = await (await app.context()).newPage();
    await visitor.goto(s.path);
    await visitor.getByRole("heading", { name: "This link doesn't work" }).waitFor();
  });

  test("the owner shares from the note's menu, sees the mark, and stops sharing in Settings", async () => {
    await app.api.create({ title: "Menu shared", body: "# Menu shared\nhello" });
    const page = await app.open();
    const row = page
      .getByRole("navigation", { name: "Notes" })
      .getByRole("listitem")
      .filter({ has: page.getByRole("button", { name: "Menu shared" }) });
    await row.getByRole("button", { name: 'Options for "Menu shared"' }).click();
    await page.getByRole("menuitem", { name: "Share…" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: "Create link" }).click();
    const link = await eventually(async () => {
      const value = await dialog.getByRole("textbox", { name: "Link" }).inputValue();
      expect(value).toMatch(/\/s\/[\w-]{43}$/);
      return value;
    });
    await page.keyboard.press("Escape");
    await row.getByLabel("Shared by link").waitFor();

    const visitor = await (await app.context()).newPage();
    await visitor.goto(link);
    await visitor.getByText("hello").waitFor();

    await openNote(page, "Menu shared");
    await page.getByRole("button", { name: "Shared link" }).waitFor();
    await page.goto("/settings");
    const section = page.getByRole("region", { name: "Shared notes" });
    await section.getByRole("button", { name: "Menu shared", exact: true }).waitFor();
    await section.getByRole("button", { name: 'Stop sharing "Menu shared"' }).click();
    await section
      .getByRole("button", { name: "Menu shared", exact: true })
      .waitFor({ state: "detached" });
    await visitor.reload();
    await visitor.getByRole("heading", { name: "This link doesn't work" }).waitFor();
  }, 25_000);
});
