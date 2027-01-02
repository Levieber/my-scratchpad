// What this device hasn't sent is part of the person's notes: links and forms find a note whose
// create hasn't arrived, and go by a rename or a delete that waits.
import { expect } from "bun:test";

import {
  describeE2E,
  eventually,
  failing,
  goOffline,
  openNote,
  row,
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

  test("a link by id to a note whose delete waits starts none titled with the id", async () => {
    const { id } = await app.api.create({ title: "Going by id", body: "deleted here" });
    await app.api.create({ title: "Pointing", body: `See [[${id}|the one going]]` });
    const page = await app.open(1280);
    await page.route(`**/api/notes/${id}`, (route) =>
      route.request().method() === "DELETE" ? route.abort() : route.fallback(),
    );
    await row(page, "Going by id").click({ button: "right" });
    await page.getByRole("menuitem", { name: "Delete" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
    await row(page, "Going by id").waitFor({ state: "detached" });
    await openNote(page, "Pointing");
    await page.getByRole("button", { name: /^the one going/ }).click();
    await at(page, id);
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
    // The list, still there until the note opens, shows its text too.
    await page.getByRole("button", { name: "Back to list" }).waitFor();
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

  for (const another of [false, true])
    test(`online, a form whose page is in doubt says so, ${another ? "with" : "without"} another of its title`, async () => {
      const { id } = await app.api.create({ title: `Doubted ${another}`, body: "here" });
      await app.api.create({ title: `Doubting ${another}`, body: formInto(`Doubted ${another}`) });
      const page = await app.open(1280);
      await openNote(page, `Doubted ${another}`);
      await page.route(`**/api/notes/${id}`, (route) =>
        route.request().method() === "GET" ? route.fallback() : route.abort(),
      );
      await write(page, "typed while it is renamed elsewhere ");
      await eventually(async () => expect((await unsent(page)).map((p) => p.id)).toContain(id));
      await app.api.update(id, { title: `Taken ${another}` });
      if (another) await app.api.create({ title: `Doubted ${another}`, body: "another" });
      await openNote(page, `Doubting ${another}`);
      await page.getByRole("tab", { name: "Read" }).click();
      const card = page.locator("[data-slot=pad-form]");
      await card.getByRole("textbox", { name: "Name" }).fill("Kept");
      await card.getByRole("button").last().click();
      await card.getByText(/^Not added: Can't tell yet which note this is/).waitFor();
    });

  test("offline after a reload, links go by what the service worker kept", async () => {
    const { id } = await app.api.create({ title: "Read before", body: "kept" });
    const { id: gone } = await app.api.create({ title: "Deleted since", body: "kept too" });
    const { id: host } = await app.api.create({
      title: "Kept host",
      body: `See [[Read before]], [[Never there]] and [[${gone}|the deleted one]]`,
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
      await page.reload();
      await page.goto(`/notes/${gone}`);
      await page.getByText("kept too").first().waitFor();
      await app.call("DELETE", `/api/notes/${gone}`);
      await page.goto(`/notes/${host}`);
      const links = page.waitForResponse(`**/api/notes/${host}/links`);
      await page.reload();
      await links;
      await page.getByRole("button", { name: /^Never there \(No note yet/ }).waitFor();
      await context.setOffline(true);
      await page.reload();
      // The copy kept of a note that the server says is gone isn't one to open.
      await page.getByRole("button", { name: /^the deleted one \(Not found on this/ }).waitFor();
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

  test("offline, a missing link stays as it is drawn when its note's links are asked for again", async () => {
    const { id } = await app.api.create({ title: "Never opened", body: "See [[Nobody here]]" });
    const page = await app.open(1280);
    await page.clock.install();
    await row(page, "Never opened").waitFor();
    await goOffline(page);
    await openNote(page, "Never opened");
    const link = page.getByRole("button", { name: /^Nobody here \(Not found on this device/ });
    await link.focus();
    for (let polls = 0; polls < 2; polls++) {
      const asked = page.waitForRequest(`**/api/notes/${id}/links`);
      await page.clock.runFor(6000);
      await asked;
    }
    // Drawn again as another kind of link, it would lose the keyboard's place.
    expect(await link.evaluate((el) => el === document.activeElement)).toBe(true);
  });

  test("offline, a link stops looking missing once the page tree shows its note", async () => {
    const { id: above } = await app.api.create({ title: "Branch", body: "x" });
    const { id: under } = await app.api.create({
      title: "Leaf only there",
      body: "x",
      parent_id: above,
    });
    const { id: host } = await app.api.create({ title: "Under a tree", body: "x" });
    const context = await app.browser.newContext({
      baseURL: app.server.url.href,
      viewport: { width: 1280, height: 800 },
      serviceWorkers: "allow",
      locale: "en-US",
    });
    try {
      context.setDefaultTimeout(10_000);
      const page = await context.newPage();
      await page.goto(`/notes/${host}`);
      await page.evaluate(() => navigator.serviceWorker.ready);
      await page.reload();
      const branch = page.getByRole("button", { name: /subpages of Branch|pages.*Branch/i });
      const leaf = page.getByRole("link", { name: "Leaf only there" });
      await branch.click();
      await leaf.waitFor();
      await branch.click();
      await leaf.waitFor({ state: "detached" });
      await context.setOffline(true);
      await page.reload();
      await write(page, "[[Leaf only there]] ");
      await page.getByRole("tab", { name: "Read" }).click();
      await page
        .getByRole("button", { name: /^Leaf only there \(Not found on this device/ })
        .waitFor();
      await branch.click();
      const link = page.getByRole("button", { name: "Leaf only there", exact: true });
      await link.click();
      await at(page, under);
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
    await page.getByRole("button", { name: /^Who knows \(Not found on this device/ }).click();
    await page.getByText("Can't tell yet whether a note is titled “Who knows”").waitFor();
    expect(await page.getByPlaceholder("Title").inputValue()).toBe("Offline links");
    await page.getByRole("button", { name: "Made offline", exact: true }).click();
    await at(page, id);
  });
});
