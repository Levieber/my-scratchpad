// What this device hasn't sent is part of the person's notes: links and forms find a note whose
// create hasn't arrived, and go by a rename or a delete that waits.
import { expect } from "bun:test";

import { describeE2E, eventually, goOffline, openNote, row, test, useApp } from "@test/e2e/support";
import type { Page } from "playwright-core";

describeE2E("notes the server doesn't have yet", () => {
  const app = useApp();

  /** Opens `host`, then leaves an unsent note titled `title` behind: no create reaches the server. */
  const withUnsent = async (host: string, title: string, body = "typed here", hostBody = "x") => {
    const { id: hostId } = await app.api.create({ title: host, body: hostBody });
    const page = await app.open(1280);
    await page.route("**/api/notes", (route) =>
      route.request().method() === "POST" ? route.abort() : route.fallback(),
    );
    await page.keyboard.press("Control+Alt+n");
    await page.getByPlaceholder("Title").fill(title);
    await page.getByLabel("Body").fill(body);
    const id = await eventually(async () => {
      const found = (await unsent(page)).find((p) => p.fields.title === title);
      expect(found?.fields.body).toBe(body);
      return found!.id;
    });
    await openNote(page, host);
    return { page, id, hostId };
  };
  const unsent = (page: Page) =>
    page.evaluate(() =>
      Object.keys(localStorage)
        .filter((key) => key.startsWith("pad-outbox"))
        .flatMap(
          (key) =>
            JSON.parse(localStorage.getItem(key)!) as {
              id: string;
              fields: { title: string; body: string; parent_id?: string | null };
            }[],
        ),
    );
  const write = async (page: Page, text: string) => {
    await page.getByRole("tab", { name: "Write" }).click();
    await page.getByLabel("Body").fill("");
    await page.getByLabel("Body").pressSequentially(text);
  };
  const at = (page: Page, id: string) =>
    eventually(() => expect(new URL(page.url()).pathname).toBe(`/notes/${id}`));

  test("a link to its title opens it, and starts no second one", async () => {
    const { page, id } = await withUnsent("Linking", "Only here");
    await write(page, "See [[Only here]] ");
    await page.getByRole("tab", { name: "Read" }).click();
    await page.getByRole("button", { name: "Only here", exact: true }).click();
    await at(page, id);
  });

  test("a form puts its entries under it by its title", async () => {
    const form = [
      "```pad-form",
      'into = "Entries here"',
      'title = "name"',
      "",
      "[[field]]",
      'name = "name"',
      'label = "Name"',
      'type = "text"',
      "required = true",
      "```",
    ].join("\n");
    const { page, id } = await withUnsent("Form", "Entries here", "the page", form);
    const card = page.locator("[data-slot=pad-form]");
    await card.getByRole("textbox", { name: "Name" }).fill("First entry");
    await card.getByRole("button").last().click();
    await eventually(async () => {
      const entry = (await unsent(page)).find((p) => p.fields.title === "First entry");
      expect(entry?.fields.parent_id).toBe(id);
    });
  });

  test("a link goes by a rename that waits: the new title opens the note, the old one starts another", async () => {
    const { id } = await app.api.create({ title: "Old name", body: "renamed" });
    await app.api.create({ title: "Renaming", body: "x" });
    const page = await app.open(1280);
    await page.route(`**/api/notes/${id}`, (route) =>
      route.request().method() === "PATCH" ? route.abort() : route.fallback(),
    );
    await openNote(page, "Old name");
    await page.getByPlaceholder("Title").fill("New name");
    await eventually(async () =>
      expect((await unsent(page)).map((p) => p.fields.title)).toContain("New name"),
    );
    await openNote(page, "Renaming");
    await write(page, "[[New name]] and [[Old name]] ");
    await page.getByRole("tab", { name: "Read" }).click();
    await page.getByRole("button", { name: "New name", exact: true }).click();
    await at(page, id);
    await openNote(page, "Renaming");
    await page.getByRole("button", { name: /^Old name/ }).click();
    await eventually(async () =>
      expect(await page.getByPlaceholder("Title").inputValue()).toBe("Old name"),
    );
    expect(new URL(page.url()).pathname).not.toBe(`/notes/${id}`);
  });

  test("a link to a note whose delete waits starts another", async () => {
    const { id } = await app.api.create({ title: "Going", body: "deleted here" });
    await app.api.create({ title: "Deleting", body: "See [[Going]]" });
    const page = await app.open(1280);
    await page.route(`**/api/notes/${id}`, (route) =>
      route.request().method() === "DELETE" ? route.abort() : route.fallback(),
    );
    await row(page, "Going").click({ button: "right" });
    await page.getByRole("menuitem", { name: "Delete" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
    await row(page, "Going").waitFor({ state: "detached" });
    await openNote(page, "Deleting");
    await page.getByRole("button", { name: /^Going/ }).click();
    await eventually(async () =>
      expect(await page.getByPlaceholder("Title").inputValue()).toBe("Going"),
    );
    expect(new URL(page.url()).pathname).not.toBe(`/notes/${id}`);
  });

  test("offline, a link opens one made here; to a title not known it says so and starts none", async () => {
    const { page, id } = await withUnsent("Offline links", "Made offline");
    await write(page, "[[Made offline]] and [[Who knows]] ");
    await page.getByRole("tab", { name: "Read" }).click();
    await goOffline(page);
    await page.getByRole("button", { name: "Who knows", exact: true }).click();
    await page.getByText("can't tell whether a note is titled “Who knows”").waitFor();
    expect(await page.getByPlaceholder("Title").inputValue()).toBe("Offline links");
    await page.getByRole("button", { name: "Made offline", exact: true }).click();
    await at(page, id);
  });
});
