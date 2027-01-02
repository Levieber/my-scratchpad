// What this device hasn't sent is part of the person's notes: links and forms find a note whose
// create hasn't arrived, and go by a rename or a delete that waits.
import { expect } from "bun:test";

import { missingLink, newNote, noteOpened } from "@test/e2e/steps";
import {
  describeE2E,
  eventually,
  failing,
  goOffline,
  openNote,
  row,
  settled,
  test,
  useApp,
} from "@test/e2e/support";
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
    await newNote(page);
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
  const formInto = (title: string) =>
    [
      "```pad-form",
      `into = "${title}"`,
      'title = "name"',
      "",
      "[[field]]",
      'name = "name"',
      'label = "Name"',
      'type = "text"',
      "required = true",
      "```",
    ].join("\n");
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
    const form = formInto("Entries here");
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

  test("a link opens a note brought back by Undo while its restore waits", async () => {
    const { id } = await app.api.create({ title: "Back soon", body: "undone" });
    await app.api.create({ title: "Undoing", body: "See [[Back soon]]" });
    const page = await app.open(1280);
    await row(page, "Back soon").click({ button: "right" });
    await page.getByRole("menuitem", { name: "Delete" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
    await eventually(async () =>
      expect((await fetch(new URL(`/api/notes/${id}`, app.server.url))).status).toBe(404),
    );
    await page.route(`**/api/notes/${id}/restore`, (route) => route.abort());
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await at(page, id);
    await noteOpened(page);
    await openNote(page, "Undoing");
    await page.getByRole("button", { name: "Back soon", exact: true }).click();
    await at(page, id);
  });

  test("while the server fails, a link still opens a note that waits here", async () => {
    const { page, id } = await withUnsent("Failing", "Kept safe");
    await write(page, "See [[Kept safe]] ");
    await page.getByRole("tab", { name: "Read" }).click();
    await failing(page.context(), /\/api\/notes\/named\?/);
    await page.getByRole("button", { name: "Kept safe", exact: true }).click();
    await at(page, id);
  });

  test("online, a form whose page a waiting change leaves in doubt says so, not to get online", async () => {
    const { id } = await app.api.create({ title: "Doubted", body: "here" });
    await app.api.create({ title: "Doubting", body: formInto("Doubted") });
    const page = await app.open(1280);
    await openNote(page, "Doubted");
    await page.route(`**/api/notes/${id}`, (route) =>
      route.request().method() === "GET" ? route.fallback() : route.abort(),
    );
    await write(page, "typed while it is renamed elsewhere ");
    await eventually(async () => expect((await unsent(page)).map((p) => p.id)).toContain(id));
    await app.api.update(id, { title: "Taken" });
    await openNote(page, "Doubting");
    await page.getByRole("tab", { name: "Read" }).click();
    const card = page.locator("[data-slot=pad-form]");
    await card.getByRole("textbox", { name: "Name" }).fill("Kept");
    await card.getByRole("button").last().click();
    await card.getByText(/^Not added: Can't tell yet which note this is/).waitFor();
  });

  test("the [[ picker offers it", async () => {
    const { page } = await withUnsent("Picking", "Picked unsent");
    await write(page, "See [[Picked");
    await page
      .getByRole("listbox", { name: "Link to a note" })
      .getByRole("option", { name: /Picked unsent/ })
      .waitFor();
  });

  test("a search by its words finds it", async () => {
    const { page } = await withUnsent("Searching", "Findable", "a marmalade word");
    await page.getByRole("button", { name: "Back to list" }).click();
    // Until the answer, the list still shows the notes of the last search.
    const answered = page.waitForResponse(/\/api\/notes\?.*marmalade/);
    await page.getByRole("combobox", { name: "Search" }).fill("marmalade");
    await (await answered).finished();
    await settled(page);
    await page
      .getByRole("navigation", { name: "Notes" })
      .getByRole("button", { name: "Findable", exact: true })
      .waitFor();
  });

  test("a note it links to says so", async () => {
    const { page } = await withUnsent("Linked to", "Linker", "See [[Linked to]]");
    await page
      .getByRole("navigation", { name: "Linked from" })
      .getByRole("button", { name: "Linker" })
      .waitFor();
  });

  test("a note stops saying that it is linked from one whose link is gone here", async () => {
    await app.api.create({ title: "Once linked", body: "x" });
    const { id } = await app.api.create({ title: "Once linking", body: "See [[Once linked]]" });
    const page = await app.open(1280);
    await openNote(page, "Once linked");
    const from = page.getByRole("navigation", { name: "Linked from" });
    await from.getByRole("button", { name: "Once linking" }).click();
    await at(page, id);
    await page.route(`**/api/notes/${id}`, (route) =>
      route.request().method() === "PATCH" ? route.abort() : route.fallback(),
    );
    await write(page, "No link ");
    await eventually(async () => expect((await unsent(page)).map((p) => p.id)).toContain(id));
    const answered = page.waitForResponse(/\/backlinks$/);
    await openNote(page, "Once linked");
    await (await answered).finished();
    await settled(page);
    expect(await from.count()).toBe(0);
  });

  test("a note stays linked from one that waits here while it isn't known which note the title names", async () => {
    const { id: target } = await app.api.create({ title: "Maybe named", body: "x" });
    const { id } = await app.api.create({ title: "Still linking", body: "See [[Maybe named]]" });
    const page = await app.open(1280);
    await openNote(page, "Still linking");
    await page.route(`**/api/notes/${id}`, (route) =>
      route.request().method() === "PATCH" ? route.abort() : route.fallback(),
    );
    await write(page, "Still [[Maybe named]] ");
    await eventually(async () => expect((await unsent(page)).map((p) => p.id)).toContain(id));
    // Nobody says which note it is: the server can't be asked, and no list here has it.
    const asked = page.waitForRequest("**/api/notes/named?*");
    await page.route("**/api/notes/named?*", (route) => route.abort());
    await page.goto(`/notes/${target}`);
    await asked;
    await settled(page);
    await page
      .getByRole("navigation", { name: "Linked from" })
      .getByRole("button", { name: "Still linking" })
      .waitFor();
  });

  test("a note under a page that no list here has is found under it", async () => {
    const { id } = await app.api.create({ title: "Unread page", body: "x" });
    await app.api.create({ title: "Already under", body: "x", parent_id: id });
    const page = await app.open(1280, `/notes/${id}`);
    await page.route("**/api/notes", (route) =>
      route.request().method() === "POST" ? route.abort() : route.fallback(),
    );
    await page.getByRole("button", { name: "Subpage", exact: true }).click();
    await page.getByPlaceholder("Title").fill("Waiting under");
    await page.getByLabel("Body").fill("x");
    await eventually(async () =>
      expect(
        (await unsent(page)).find((p) => p.fields.title === "Waiting under")?.fields.body,
      ).toBe("x"),
    );
    // The rail's tree would bring the page too: without it, only what the note needs is asked.
    await page.route(/\/api\/notes\?.*parent=none/, () => {});
    await page.goto(`/notes?q=in:${id}`);
    await row(page, "Waiting under").waitFor();
  });

  test("an edit brings its note into a search, and it stays there once sent", async () => {
    const { id } = await app.api.create({ title: "Edited later", body: "plain" });
    const page = await app.open(1280);
    await openNote(page, "Edited later");
    const held = `**/api/notes/${id}`;
    await page.route(held, (route) =>
      route.request().method() === "PATCH" ? route.abort() : route.fallback(),
    );
    await write(page, "now with quince jam ");
    await eventually(async () => expect((await unsent(page)).map((p) => p.id)).toContain(id));
    await page.getByRole("button", { name: "Back to list" }).click();
    const answered = page.waitForResponse(/\/api\/notes\?.*quince/);
    await page.getByRole("combobox", { name: "Search" }).fill("quince");
    await (await answered).finished();
    await row(page, "Edited later").waitFor();
    // The list is answered anew only after the write: nothing but what landed keeps the row.
    await page.route(/\/api\/notes\?.*quince/, () => {});
    await page.unroute(held);
    await eventually(async () => expect(await unsent(page)).toEqual([]));
    await settled(page);
    await row(page, "Edited later").waitFor({ timeout: 500 });
  });

  test("a note that an unsent one is under is offered for `in:`, and finds it", async () => {
    const { page, id } = await withUnsent("Shelf", "Top shelf");
    await openNote(page, "Top shelf");
    await page.getByRole("button", { name: "Subpage", exact: true }).click();
    await page.getByPlaceholder("Title").fill("Lower shelf");
    await page.getByLabel("Body").fill("under it");
    await eventually(async () =>
      expect((await unsent(page)).find((p) => p.fields.parent_id === id)?.fields.body).toBe(
        "under it",
      ),
    );
    await page.goto("/notes");
    const search = page.getByRole("combobox", { name: "Search" });
    await search.pressSequentially("in:Top");
    await page.getByRole("option", { name: /Top shelf/ }).click();
    await row(page, "Lower shelf").waitFor();
  });

  test("offline after a reload, links go by what the service worker kept", async () => {
    const { id } = await app.api.create({ title: "Read before", body: "kept" });
    const { id: host } = await app.api.create({
      title: "Kept host",
      body: "See [[Read before]] and [[Never there]]",
    });
    const context = await app.browser.newContext({
      baseURL: app.server.url.href,
      viewport: { width: 1280, height: 800 },
      serviceWorkers: "allow",
      locale: "en-US",
    });
    try {
      context.setDefaultTimeout(10_000);
      const page = await context.newPage();
      await page.goto(`/notes/${id}`);
      await page.evaluate(() => navigator.serviceWorker.ready);
      await page.goto(`/notes/${host}`);
      const links = page.waitForResponse(`**/api/notes/${host}/links`);
      await page.reload();
      await links;
      await missingLink(page, "Never there").waitFor();
      await context.setOffline(true);
      await page.reload();
      // Still drawn missing, without the promise that a click creates it, which only the server can back.
      await page.getByRole("button", { name: /^Never there \(Not found on this device/ }).click();
      await page.getByText(/Can't tell yet whether a note is titled “Never there”/).waitFor();
      await at(page, host);
      await page.getByRole("button", { name: "Read before", exact: true }).click();
      await at(page, id);
      // Written offline, nobody was asked about these: one looks like an id, and one is an id.
      await write(page, `[[Marmalade]] and [[${host}|the host]] `);
      await page.getByRole("tab", { name: "Read" }).click();
      await page.getByRole("button", { name: /^Marmalade \(Not found on this device/ }).waitFor();
      await page.getByRole("button", { name: "the host", exact: true }).click();
      await at(page, host);
    } finally {
      await context.close();
    }
  });

  test("offline, a form isn't sent to the one page of its title this device has read", async () => {
    await app.api.create({ title: "Maybe two", body: "read here" });
    await app.api.create({
      title: "Unsure form",
      body: formInto("Maybe two"),
    });
    const page = await app.open(1280);
    await openNote(page, "Unsure form");
    const card = page.locator("[data-slot=pad-form]");
    await card.getByRole("textbox", { name: "Name" }).fill("Lost entry");
    await goOffline(page);
    await card.getByRole("button").last().click();
    await card.getByText(/^Not added/).waitFor();
    // The answers stay, to send again.
    expect(await card.getByRole("textbox", { name: "Name" }).inputValue()).toBe("Lost entry");
    expect(await unsent(page)).toEqual([]);
  });

  test("offline, a link opens one made here; to a title not known it says so and starts none", async () => {
    const { page, id } = await withUnsent("Offline links", "Made offline");
    await write(page, "[[Made offline]] and [[Who knows]] ");
    await page.getByRole("tab", { name: "Read" }).click();
    await goOffline(page);
    await missingLink(page, "Who knows").click();
    await page.getByText("Can't tell yet whether a note is titled “Who knows”").waitFor();
    expect(await page.getByPlaceholder("Title").inputValue()).toBe("Offline links");
    await page.getByRole("button", { name: "Made offline", exact: true }).click();
    await at(page, id);
  });
});
