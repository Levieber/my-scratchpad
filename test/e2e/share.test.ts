// Share links in a real browser: the owner makes one from a note's menu, and a visitor with no
// token reads the note on its own page, embedded views listing only what is shared too.
import { expect } from "bun:test";

import { describeE2E, eventually, openNote, test, useApp, violations } from "@test/e2e/support";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import type { ShareResult } from "@/shared/domain/domain";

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

  // A standalone shared page has no workspace rail: it stays in the centred `reading` column
  // (960 px) at a laptop's width and on a large monitor.
  for (const [width, height] of [
    [1280, 800],
    [2560, 1440],
  ] as const)
    test(`at ${width} px the shared page reads in the centred reading column`, async () => {
      const note = await app.api.create({ title: "Same measure", body: "# Same measure\n\nText." });
      const { share: s } = await share(note.id);
      const visitor = await (await app.context(width)).newPage();
      await visitor.setViewportSize({ width, height });
      await visitor.goto(s.path);
      await visitor.getByRole("heading", { name: "Same measure" }).waitFor();
      const box = (await visitor.locator("[data-slot=pad-shared]").boundingBox())!;
      const centre = box.x + box.width / 2 - width / 2;

      expect(box.width).toBeGreaterThan(800);
      expect(box.width).toBeLessThanOrEqual(960);
      expect(Math.abs(centre)).toBeLessThanOrEqual(2);
    });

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

    const [shown, empty] = [
      visitor.getByRole("region", { name: "Embedded view" }).nth(0),
      visitor.getByRole("region", { name: "Embedded view" }).nth(1),
    ];
    await shown.getByRole("link", { name: "Lemon cake" }).waitFor();
    expect(await shown.getByText("Secret bread").count()).toBe(0);
    await empty.getByText("This view's notes aren't shared.").waitFor();
    // Nothing of a search shows, not even as a name.
    expect(await visitor.getByText("#bake").count()).toBe(0);
    expect(await violations(visitor)).toEqual([]);
    expect(await visitor.evaluate(() => document.querySelector('link[rel="manifest"]'))).toBeNull();

    await shown.getByRole("link", { name: "Lemon cake" }).click();
    await visitor.getByRole("heading", { name: "Lemon cake" }).waitFor();
    expect(failures).toEqual([]);
  }, 25_000);

  test("a shared note's embeds use the app's layouts, read-only", async () => {
    const todo = await app.api.create({
      title: "Shared todo",
      body: "# Shared todo\nWash the dishes.",
      tags: ["chores", "status:todo"],
    });
    const done = await app.api.create({
      title: "Shared done",
      body: "# Shared done\nDried.",
      tags: ["chores", "status:done"],
    });
    await app.api.create({ title: "Unshared chore", body: "x", tags: ["chores", "status:todo"] });
    const home = await app.api.create({
      title: "Home",
      body: `# Home\n\n${block("query: #chores\nlayout: board")}\n\n${block("query: #chores\nlayout: grid")}`,
    });
    await share(todo.id);
    await share(done.id);
    const { share: s } = await share(home.id);

    const visitor = await (await app.context(1280)).newPage();
    const failures: string[] = [];
    visitor.on("console", (m) => m.type() === "error" && failures.push(m.text()));
    await visitor.goto(s.path);
    const embedded = visitor.getByRole("region", { name: "Embedded view" });
    const [board, grid] = [embedded.nth(0), embedded.nth(1)];
    await board
      .getByRole("region", { name: "todo" })
      .getByRole("link", { name: "Shared todo" })
      .waitFor();
    await board
      .getByRole("region", { name: "done" })
      .getByRole("link", { name: "Shared done" })
      .waitFor();
    // Its tags don't show, only the ones its columns read; nothing of the note that isn't shared.
    expect(await board.getByText("#chores").count()).toBe(0);
    expect(await visitor.getByText("Unshared chore").count()).toBe(0);
    // An empty column is somewhere to move a note to: a visitor moves none, so it isn't shown.
    expect(await board.getByRole("region", { name: "Doing" }).count()).toBe(0);
    expect(await board.getByRole("region", { name: "No status" }).count()).toBe(0);
    // Read-only: no menus, nothing to drag, no columns picker.
    expect(await visitor.getByRole("button", { name: /^Options for/ }).count()).toBe(0);
    expect(await visitor.locator("[draggable=true]").count()).toBe(0);
    expect(await visitor.locator("button[aria-haspopup]", { hasText: /^Columns/ }).count()).toBe(0);
    await grid.getByText("Wash the dishes.").waitFor();
    expect(await visitor.getByRole("dialog").count()).toBe(0);
    expect(await violations(visitor)).toEqual([]);

    await grid.getByRole("link", { name: "Shared done" }).click();
    await visitor.getByRole("heading", { name: "Shared done" }).waitFor();
    expect(failures).toEqual([]);
  }, 25_000);

  test("a link to a shared note leads to its page; one to a note that isn't shared is text, and said once", async () => {
    const packing = await app.api.create({ title: "Packing list", body: "# Packing list\nSocks." });
    await app.api.create({ title: "Hotel booking", body: "# Hotel booking" });
    const trip = await app.api.create({
      title: "Lisbon",
      body: "# Lisbon\nCheck [[Packing list]] and [[Hotel booking|the hotel]].",
    });
    const packed = await share(packing.id);
    const { share: s } = await share(trip.id);

    const visitor = await (await app.context(390)).newPage();
    // What a browser sends of an address stops at its `#`.
    const asked: string[] = [];
    visitor.on("request", (r) => asked.push(r.url().split("#")[0]!));
    await visitor.goto(s.path);
    await visitor.getByRole("heading", { name: "Lisbon" }).waitFor();
    expect(await visitor.getByRole("link", { name: "the hotel" }).count()).toBe(0);
    await visitor.getByText("the hotel (not shared)").waitFor();
    await visitor.getByText("Ask whoever sent you this link to share them too.").waitFor();
    expect(await violations(visitor)).toEqual([]);

    await visitor.getByRole("link", { name: "Packing list" }).click();
    await visitor.getByText("Socks.").waitFor();
    // Back is another secret on the same page, which the browser doesn't load by itself.
    await visitor.goBack();
    await visitor.getByRole("heading", { name: "Lisbon" }).waitFor();
    await visitor.goForward();
    await visitor.getByText("Socks.").waitFor();
    expect(asked.some((url) => url.includes("/api/shared/note"))).toBe(true);
    for (const { token } of [s, packed.share])
      expect(asked.filter((url) => url.includes(token))).toEqual([]);
    // Everything on this page is shared: nothing to ask for.
    expect(await visitor.getByText("Ask whoever sent you this link").count()).toBe(0);
  }, 25_000);

  test("a link to a heading, and a footnote, scroll the page and keep the link's secret", async () => {
    const filler = "Text.\n\n".repeat(60);
    const { share: s } = await share(
      (
        await app.api.create({
          title: "Long read",
          body: `# Long read\n[Déjà vu](#deja-vu)\n\nClaim[^1]\n\n${filler}## Déjà vu\n\n${filler}[^1]: Proof.`,
        })
      ).id,
    );
    const visitor = await (await app.context(390)).newPage();
    await visitor.goto(s.path);
    const address = visitor.url();
    const heading = visitor.getByRole("heading", { name: "Déjà vu" });
    const inView = (what: typeof heading) =>
      what.evaluate((el) => {
        const { top, bottom } = el.getBoundingClientRect();
        return top >= 0 && bottom <= innerHeight;
      });
    await heading.waitFor();
    expect(await inView(heading)).toBe(false);
    await visitor.getByRole("button", { name: "Déjà vu" }).press("Enter");
    await eventually(async () => expect(await inView(heading)).toBe(true));

    const claim = visitor.getByRole("button", { name: "1", exact: true });
    await claim.click();
    await eventually(async () => expect(await inView(visitor.getByText("Proof."))).toBe(true));
    await visitor.getByRole("button", { name: "Back to reference 1" }).click();
    await eventually(async () => expect(await inView(claim)).toBe(true));
    expect(await violations(visitor)).toEqual([]);

    expect([visitor.url(), visitor.context().pages().length]).toEqual([address, 1]);
    await visitor.reload();
    await heading.waitFor();
  }, 25_000);

  test("a link cut short says it doesn't work, rather than asking a visitor for a token", async () => {
    const { share: s } = await share((await app.api.create({ title: "Cut short" })).id);
    const visitor = await (await app.context(390)).newPage();
    await visitor.goto(s.path.slice(0, -5));
    await visitor.getByRole("heading", { name: "This link doesn't work" }).waitFor();
    expect(await visitor.getByRole("dialog").count()).toBe(0);
  });

  test("a link with its secret in the path still opens the note", async () => {
    const note = await app.api.create({ title: "Handed out", body: "# Handed out" });
    const { share: s } = await share(note.id);
    const visitor = await (await app.context(390)).newPage();
    await visitor.goto(`/s/${s.token}`);
    await visitor.getByRole("heading", { name: "Handed out" }).waitFor();
  });

  test("a revoked link says it doesn't work", async () => {
    const note = await app.api.create({ title: "Short lived", body: "# Short lived" });
    const { share: s } = await share(note.id);
    await fetch(new URL(`/api/notes/${note.id}/share`, app.server.url), { method: "DELETE" });
    const visitor = await (await app.context()).newPage();
    await visitor.goto(s.path);
    await visitor.getByRole("heading", { name: "This link doesn't work" }).waitFor();
  });

  test("a proxy answering for the server doesn't tell a visitor the link is gone", async () => {
    const visitor = await (await app.context(390)).newPage();
    await visitor.route("**/api/shared/**", (route) =>
      route.fulfill({ status: 502, contentType: "text/html", body: "<h1>Bad gateway</h1>" }),
    );
    await visitor.goto("/s/any-link");
    await visitor.getByText("Can't load this note").waitFor();
    expect(await visitor.getByText("This link doesn't work").count()).toBe(0);
  });

  test("the owner shares from the note's menu, sees the mark, and revokes on /shared", async () => {
    const parent = await app.api.create({ title: "Share space", body: "# Share space" });
    await app.api.create({
      title: "Menu shared",
      body: "# Menu shared\nhello",
      parent_id: parent.id,
    });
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
      expect(value).toMatch(/\/s#[\w-]{43}$/);
      return value;
    });
    await page.keyboard.press("Escape");
    await row.getByLabel("Shared by link").waitFor();

    const visitor = await (await app.context()).newPage();
    await visitor.goto(link);
    await visitor.getByText("hello").waitFor();

    await openNote(page, "Menu shared");
    await page.getByRole("button", { name: "Shared link" }).waitFor();
    // Shared is its own page, /shared.
    await page.goto("/shared");
    const section = page.getByRole("region", { name: /^Active links/ });
    await section.getByRole("button", { name: "Menu shared", exact: true }).waitFor();
    // At 320 px all row actions wrap inside the card without overflowing its right edge.
    await page.setViewportSize({ width: 320, height: 568 });
    // Waited for: the rail leaves a narrow window a render after the resize, not with it.
    await eventually(async () => {
      const fits = await page.evaluate(() => {
        const card = document.querySelector("main li")!.getBoundingClientRect();
        return [...document.querySelectorAll("main li a, main li button")].every(
          (el) => el.getBoundingClientRect().right <= card.right + 1,
        );
      });
      expect(fits).toBe(true);
    });
    await page.setViewportSize({ width: 1280, height: 800 });
    await section.getByRole("button", { name: "Under Share space", exact: true }).waitFor();
    await section.getByRole("link", { name: 'Preview "Menu shared"' }).waitFor();
    await section.getByRole("button", { name: 'Copy link for "Menu shared"' }).waitFor();
    await section.getByRole("button", { name: 'Revoke "Menu shared"' }).click();
    const confirm = page.getByRole("alertdialog");
    await confirm.getByRole("button", { name: "Revoke", exact: true }).click();
    await section
      .getByRole("button", { name: "Menu shared", exact: true })
      .waitFor({ state: "detached" });
    await visitor.reload();
    await visitor.getByRole("heading", { name: "This link doesn't work" }).waitFor();
  }, 25_000);

  test("the owner finds an older link on /shared and renews it, ending the old one", async () => {
    const note = await app.api.create({ title: "Long shared", body: "# Long shared" });
    const { share: s } = await share(note.id);
    await app.server.run(
      Effect.flatMap(
        SqlClient.SqlClient,
        (sql) => sql`UPDATE shares SET options = '{}' WHERE note_id = ${note.id}`,
      ),
    );
    const page = await app.open(320, "/shared");
    const row = page.getByRole("listitem").filter({ hasText: "Long shared" });
    await row.getByText("Older link", { exact: true }).waitFor();
    expect(await violations(page)).toEqual([]);
    await row.getByRole("button", { name: 'Renew the link of "Long shared"' }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Renew" }).click();
    await page.getByText('"Long shared" has a new link').waitFor();
    await row.getByText("Older link", { exact: true }).waitFor({ state: "detached" });
    const link = await row.getByRole("link").getAttribute("href");
    expect(link).toMatch(/^\/s#/);

    const visitor = await (await app.context()).newPage();
    await visitor.goto(`/s/${s.token}`);
    await visitor.getByRole("heading", { name: "This link doesn't work" }).waitFor();
    await visitor.goto(link!);
    await visitor.getByRole("heading", { name: "Long shared" }).waitFor();
  }, 25_000);

  test("the public shared page renders a Warm Notebook card sheet without the workspace rail across sizes", async () => {
    const note = await app.api.create({
      title: "Sheet note",
      body: "# Sheet note\n\n- [x] Ready\n- [ ] Later",
    });
    const { share: s } = await share(note.id);
    for (const [width, height] of [
      [320, 568],
      [720, 800],
      [721, 800],
      [1280, 800],
      [2560, 1440],
    ] as const) {
      const visitor = await (await app.context(width)).newPage();
      await visitor.setViewportSize({ width, height });
      await visitor.goto(s.path);
      await visitor.getByRole("heading", { name: "Sheet note" }).waitFor();
      expect(await visitor.locator("[data-slot=pad-rail]").count()).toBe(0);
      await visitor.locator("[data-slot=pad-shared-sheet]").waitFor();
      expect(await violations(visitor)).toEqual([]);
      await visitor.close();
    }
  }, 30_000);
});
