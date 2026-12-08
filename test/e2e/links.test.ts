// Links between notes in a real browser: `[[title]]` in the Read view opens the note it names,
// the note says who links to it, and a link to a title nobody has yet starts that note.
import { expect, test } from "bun:test";

import { describeE2E, eventually, openNote, poll, settled, useApp } from "@test/e2e/support";

import type { Note } from "@/shared/domain";

describeE2E("links between notes", () => {
  const app = useApp();

  test("a link opens the note it names, which lists who links to it", async () => {
    await app.api.create({ title: "Link target", body: "the plan" });
    await app.api.create({ title: "Link source", body: "See [[link TARGET|the plan]] first." });
    const page = await app.open();
    await openNote(page, "Link source");
    await page.getByRole("tabpanel").getByRole("button", { name: "the plan" }).click();
    await eventually(async () =>
      expect(await page.getByPlaceholder("Title").inputValue()).toBe("Link target"),
    );
    const from = page.getByRole("navigation", { name: "Linked from" });
    await from.getByRole("button", { name: "Link source" }).click();
    await eventually(async () =>
      expect(await page.getByPlaceholder("Title").inputValue()).toBe("Link source"),
    );
  }, 20_000);

  test("a link finds its note among more than a screenful of newer notes that mention the title", async () => {
    await app.api.create({ title: "Ideas", body: "the first one" });
    for (let i = 0; i < 55; i++)
      await app.api.create({ body: `# Brainstorm ${i}\nIdeas for ${i}` });
    await app.api.create({ title: "Idea hub", body: "Start from [[Ideas]]." });
    const page = await app.open();
    await openNote(page, "Idea hub");
    await page.getByRole("tabpanel").getByRole("button", { name: "Ideas" }).click();
    await eventually(async () =>
      expect(await page.getByPlaceholder("Title").inputValue()).toBe("Ideas"),
    );
  }, 30_000);

  test("a link to a title shaped like an id opens its note without an error toast", async () => {
    await app.api.create({ title: "Groceries", body: "milk" });
    await app.api.create({ title: "Shopping hub", body: "Buy from [[Groceries]]." });
    const page = await app.open();
    await openNote(page, "Shopping hub");
    await page.getByRole("tabpanel").getByRole("button", { name: "Groceries" }).click();
    await eventually(async () =>
      expect(await page.getByPlaceholder("Title").inputValue()).toBe("Groceries"),
    );
    // Looking for a note with that id is a guess that fails quietly: nothing to tell the person.
    expect(await page.locator("[data-sonner-toast]").count()).toBe(0);
  }, 20_000);

  test("a link to a note nobody has yet looks missing until the note is made", async () => {
    await app.api.create({ title: "Wish target", body: "here" });
    await app.api.create({
      title: "Wishlist",
      body: "Have [[Wish target]], want [[Garden plan]].",
    });
    const page = await app.open();
    await openNote(page, "Wishlist");
    const panel = page.getByRole("tabpanel");
    const found = panel.getByRole("button", { name: "Wish target" });
    const missing = panel.getByRole("button", { name: /^Garden plan/ });
    const color = (link: typeof found) => link.evaluate((el) => getComputedStyle(el).color);
    const muted = await panel.evaluate((el) => {
      const probe = el.appendChild(document.createElement("span"));
      probe.className = "text-muted-foreground";
      const c = getComputedStyle(probe).color;
      probe.remove();
      return c;
    });
    await eventually(async () => expect(await color(missing)).toBe(muted));
    expect(await color(found)).not.toBe(muted);
    expect(await missing.evaluate((el) => getComputedStyle(el).textDecorationStyle)).toBe("dotted");

    await missing.hover();
    const tip = page.locator("[data-slot=tooltip-content][data-open]");
    await eventually(async () =>
      expect(await tip.textContent()).toBe("No note yet: click to create it"),
    );
    await page.mouse.move(0, 0);

    await missing.click();
    await eventually(async () =>
      expect(
        await page.evaluate(() => (document.activeElement as HTMLTextAreaElement | null)?.value),
      ).toBe("# Garden plan\n\n"),
    );
    await page.keyboard.type("beds by the fence");
    await eventually(async () => {
      const made = (await (await fetch(new URL("/api/notes?q=Garden", app.server.url))).json()) as {
        title: string;
      }[];
      expect(made.map((n) => n.title)).toContain("Garden plan");
    }, 10_000);

    await openNote(page, "Wishlist");
    await eventually(
      async () =>
        expect(await color(found)).toBe(
          await color(panel.getByRole("button", { name: "Garden plan", exact: true })),
        ),
      10_000,
    );
  }, 30_000);

  test("a link the server says names a note opens it, even one the search can't find", async () => {
    // Punctuation only: full-text search has no word to find it by.
    await app.api.create({ title: "???", body: "templates" });
    await app.api.create({ title: "Languages", body: "Learn [[???]] next." });
    const page = await app.open();
    const answered = page.waitForResponse((r) => new URL(r.url()).pathname.endsWith("/links"));
    await openNote(page, "Languages");
    const link = page.getByRole("tabpanel").getByRole("button", { name: "???", exact: true });
    await answered;
    await link.click();
    await eventually(async () =>
      expect(await page.getByRole("tabpanel").textContent()).toContain("templates"),
    );
    expect(
      ((await (await fetch(new URL("/api/notes", app.server.url))).json()) as Note[]).filter(
        (n) => n.title === "???",
      ),
    ).toHaveLength(1);
  }, 20_000);

  test("a note deleted elsewhere while open in Read says nothing at each poll", async () => {
    const note = await app.api.create({ title: "Doomed", body: "See [[Nowhere yet]]." });
    const page = await app.open();
    const answered = page.waitForResponse((r) => new URL(r.url()).pathname.endsWith("/links"));
    await openNote(page, "Doomed");
    await answered;
    await fetch(new URL(`/api/notes/${note.id}`, app.server.url), { method: "DELETE" });
    // A refusal would be toasted once the query gives up, after its two retries: three answers.
    let gone = 0;
    page.on("response", (r) => {
      if (new URL(r.url()).pathname.endsWith("/links") && r.status() === 404) gone++;
    });
    await eventually(async () => {
      await poll(page);
      expect(gone).toBeGreaterThanOrEqual(3);
    }, 10_000);
    await settled(page);
    expect(await page.locator("[data-sonner-toast]").count()).toBe(0);
  }, 20_000);

  test("a link to a title nobody has yet starts that note", async () => {
    await app.api.create({ title: "Link to nowhere", body: "Ideas: [[Someday project]]" });
    const page = await app.open();
    await openNote(page, "Link to nowhere");
    await page.getByRole("tabpanel").getByRole("button", { name: "Someday project" }).click();
    // The title is looked up first: type once the new note's body has the cursor.
    await eventually(async () =>
      expect(
        await page.evaluate(() => (document.activeElement as HTMLTextAreaElement | null)?.value),
      ).toBe("# Someday project\n\n"),
    );
    await page.keyboard.type("first thought");
    await eventually(async () => {
      const found = (await (
        await fetch(new URL("/api/notes?q=Someday", app.server.url))
      ).json()) as { title: string; body: string }[];
      expect(found.map((n) => n.title)).toContain("Someday project");
    }, 10_000);
  }, 20_000);
});
