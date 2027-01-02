// Links between notes in a real browser: `[[title]]` in the Read view opens the note it names,
// the note says who links to it, and a link to a title nobody has yet starts that note.
import { expect } from "bun:test";

import { missingLink } from "@test/e2e/steps";
import { describeE2E, eventually, openNote, poll, settled, test, useApp } from "@test/e2e/support";

import type { Note } from "@/shared/domain/domain";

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
    const missing = missingLink(panel, "Garden plan");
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
    const tip = page.locator("[data-slot=pad-tooltip-content][data-open]");
    await eventually(async () =>
      expect(await tip.textContent()).toBe("No note yet: click to create it"),
    );
    await page.mouse.move(0, 0);

    await missing.click();
    // The link's title is the new note's title, and the cursor waits in its empty body.
    const title = page.getByRole("textbox", { name: "Title" });
    await eventually(async () => expect(await title.inputValue()).toBe("Garden plan"));
    await eventually(async () =>
      expect(
        await page.evaluate(() => {
          const at = document.activeElement as HTMLTextAreaElement | null;
          return [at?.tagName, at?.value];
        }),
      ).toEqual(["TEXTAREA", ""]),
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
      expect(await page.getByPlaceholder("Title").inputValue()).toBe("Someday project"),
    );
    await eventually(async () =>
      expect(await page.evaluate(() => document.activeElement?.tagName)).toBe("TEXTAREA"),
    );
    await page.keyboard.type("first thought");
    await eventually(async () => {
      const found = (await (
        await fetch(new URL("/api/notes?q=Someday", app.server.url))
      ).json()) as { title: string; body: string }[];
      expect(found.find((n) => n.title === "Someday project")?.body).toBe("first thought");
    }, 10_000);
  }, 20_000);

  test("renaming a note offers to update links to its old title, dismissable or accepted", async () => {
    const target = await app.api.create({ title: "Old plan", body: "details" });
    const one = await app.api.create({ title: "Hub one", body: "See [[Old plan]]." });
    const two = await app.api.create({ title: "Hub two", body: "Read [[old plan|the plan]]." });
    const page = await app.open();
    await openNote(page, "Old plan");

    // Rename the note in the editor and wait for autosave + prompt.
    const titleInput = page.getByPlaceholder("Title");
    await titleInput.fill("New plan");
    const region = page.getByRole("region", { name: "Update links" });
    await eventually(
      async () =>
        expect(await region.textContent()).toContain('2 notes link to "Old plan". Update links'),
      10_000,
    );
    const box = region.getByRole("checkbox");
    expect(await box.getAttribute("aria-checked")).toBe("true");

    // Dismissing hides the prompt without changing linking notes.
    await region.getByRole("button", { name: "Dismiss" }).click();
    await eventually(async () => expect(await region.count()).toBe(0));
    expect(
      ((await (await fetch(new URL(`/api/notes/${one.id}`, app.server.url))).json()) as Note).body,
    ).toBe("See [[Old plan]].");

    // Rename back then to "Final plan", and accept the update.
    await titleInput.fill("Old plan");
    await eventually(async () => {
      const n = (await (
        await fetch(new URL(`/api/notes/${target.id}`, app.server.url))
      ).json()) as Note;
      expect(n.title).toBe("Old plan");
    }, 10_000);
    await titleInput.fill("Final plan");
    await eventually(
      async () =>
        expect(await region.textContent()).toContain('2 notes link to "Old plan". Update links'),
      10_000,
    );
    await region.getByRole("button", { name: "Update" }).click();
    await eventually(async () => expect(await region.count()).toBe(0), 10_000);

    // Both linking notes were updated, preserving custom text, and Linked from shows them again.
    expect(
      ((await (await fetch(new URL(`/api/notes/${one.id}`, app.server.url))).json()) as Note).body,
    ).toBe("See [[Final plan]].");
    expect(
      ((await (await fetch(new URL(`/api/notes/${two.id}`, app.server.url))).json()) as Note).body,
    ).toBe("Read [[Final plan|the plan]].");
    const from = page.getByRole("navigation", { name: "Linked from" });
    await eventually(async () => {
      const text = await from.textContent();
      expect(text).toContain("Hub one");
      expect(text).toContain("Hub two");
    }, 10_000);
  }, 30_000);

  test("renaming a title shared with another live note does not prompt to update links", async () => {
    await app.api.create({ title: "Duplicate", body: "older" });
    await app.api.create({ title: "Duplicate", body: "newer" });
    await app.api.create({ title: "Reader", body: "See [[Duplicate]]." });
    const page = await app.open();
    // Opens the newer "Duplicate" note (listed first).
    await openNote(page, "Duplicate");
    await page.getByPlaceholder("Title").fill("Unique now");
    await eventually(async () => {
      const notes = (await (await fetch(new URL("/api/notes", app.server.url))).json()) as Note[];
      expect(notes.some((n) => n.title === "Unique now")).toBe(true);
    }, 10_000);
    await settled(page);
    expect(await page.getByRole("region", { name: "Update links" }).count()).toBe(0);
  }, 20_000);

  test("a link picked after typing [[ names its note by id; one typed by hand stays as typed", async () => {
    const target = await app.api.create({ title: "Picker target", body: "here" });
    await app.api.create({ title: "Picker source", body: "" });
    const page = await app.open();
    await openNote(page, "Picker source");
    await page.getByRole("tab", { name: "Write" }).click();
    await page.getByLabel("Body").click();
    await page.keyboard.type("Typed [[By hand]] and picked [[Picker tar");
    const option = page.getByRole("listbox", { name: "Link to a note" }).getByRole("option", {
      name: "Picker target",
    });
    await eventually(async () => expect(await option.count()).toBe(1));
    // Under the line being typed, not at an edge of the text box.
    const area = (await page.getByLabel("Body").boundingBox())!;
    const list = (await page.getByRole("listbox").boundingBox())!;
    expect(list.y - area.y).toBeGreaterThan(20);
    expect(list.y - area.y).toBeLessThan(90);
    // The textarea keeps focus and says which option is lit.
    expect(await page.getByLabel("Body").getAttribute("aria-activedescendant")).toBe(
      await option.getAttribute("id"),
    );
    await option.click();
    await eventually(async () =>
      expect(await page.getByLabel("Body").inputValue()).toBe(
        `Typed [[By hand]] and picked [[${target.id}|Picker target]]`,
      ),
    );

    // At the end of a long note there is no room under the line for a long list, which goes over
    // it. Escape closes it and leaves the text.
    for (let i = 2; i <= 7; i++) await app.api.create({ title: `Picker target ${i}`, body: "" });
    await page.keyboard.type(`${"\n".repeat(60)}[[Picker tar`);
    await eventually(async () => expect(await page.getByRole("option").count()).toBeGreaterThan(5));
    await eventually(async () => {
      const text = (await page.getByLabel("Body").boundingBox())!;
      const over = (await page.getByRole("listbox").boundingBox())!;
      // Above the last line, and still next to it.
      expect(over.y + over.height).toBeLessThan(text.y + text.height - 20);
      expect(over.y + over.height).toBeGreaterThan(text.y + text.height - 100);
    });
    await page.keyboard.press("Escape");
    await eventually(async () => expect(await page.getByRole("option").count()).toBe(0));
    expect(await page.getByLabel("Body").inputValue()).toEndWith("[[Picker tar");
  }, 30_000);
  test("the note being written is not offered as a link to itself", async () => {
    await app.api.create({ title: "Mirror other", body: "here" });
    await app.api.create({ title: "Mirror self", body: "" });
    const page = await app.open();
    await openNote(page, "Mirror self");
    await page.getByRole("tab", { name: "Write" }).click();
    await page.getByLabel("Body").click();
    // Saved first: from then on the search finds this note by what is being typed.
    await page.keyboard.type("Mirror ");
    await eventually(async () => {
      const found = (await (
        await fetch(new URL("/api/notes?q=Mirror", app.server.url))
      ).json()) as Note[];
      expect(found.find((n) => n.title === "Mirror self")?.body).toContain("Mirror");
    }, 10_000);
    await page.keyboard.type("[[Mirror");
    const options = page.getByRole("option");
    await eventually(async () => expect(await options.allTextContents()).toEqual(["Mirror other"]));
  }, 30_000);
});
