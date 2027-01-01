// Share links in a real browser: the owner makes one from a note's menu, and a visitor with no
// token reads the note on its own page, embedded views listing only what is shared too.
import { expect } from "bun:test";

import {
  describeE2E,
  eventually,
  failing,
  openNote,
  poll,
  scrollers,
  test,
  testIn,
  useApp,
  violations,
} from "@test/e2e/support";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";
import type { Locator } from "playwright-core";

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

  const visit = async (path: string, width: number, height: number) => {
    const visitor = await (await app.context(width)).newPage();
    await visitor.setViewportSize({ width, height });
    await visitor.goto(path);
    return visitor;
  };

  const paragraphs = "A line of the note.\n\n".repeat(80);

  // A standalone shared page has no workspace rail: its sheet stays centred at a laptop's width and
  // on a large monitor, as wide as what the note shows needs.
  for (const [width, height] of [
    [1280, 800],
    [2560, 1440],
  ] as const)
    test(`at ${width} px prose reads in a 760 px sheet, and a table gets a 960 px one, both centred`, async () => {
      const long = "Words that fill a line of the sheet from one side to the other. ".repeat(6);
      const table = "| a | b |\n| --- | --- |\n| 1 | 2 |";
      for (const [body, sheet] of [
        [`# Measured\n\n${long}`, 760],
        [`# Measured\n\n${long}\n\n${table}`, 960],
      ] as const) {
        const { share: s } = await share((await app.api.create({ title: "Measured", body })).id);
        const visitor = await visit(s.path, width, height);
        await visitor.getByRole("heading", { name: "Measured" }).waitFor();
        const box = (await visitor.locator("[data-slot=pad-shared-sheet]").boundingBox())!;
        expect(Math.round(box.width)).toBe(sheet);
        // The window's own scrollbar takes a little of one side.
        expect(Math.abs(box.x + box.width / 2 - width / 2)).toBeLessThanOrEqual(8);
        // Prose stops at a comfortable length in either.
        const line = (await visitor.getByText("Words that fill").boundingBox())!;
        expect(line.width).toBeLessThanOrEqual(720);
        await visitor.close();
      }
    });

  for (const [width, height] of [
    [1280, 800],
    [1920, 1080],
  ] as const)
    test(`at ${width} px the wheel scrolls the note from the margin beside its sheet`, async () => {
      const { share: s } = await share(
        (await app.api.create({ title: "Wheel", body: `# Wheel\n\n${paragraphs}` })).id,
      );
      const visitor = await visit(s.path, width, height);
      await visitor.getByText("A line of the note.").first().waitFor();
      await visitor.mouse.move(20, height / 2);
      await visitor.mouse.wheel(0, 600);
      await eventually(async () =>
        expect(await visitor.evaluate(() => scrollY)).toBeGreaterThan(300),
      );
      expect((await scrollers(visitor)).map((el) => el.name)).toEqual(["html"]);
    });

  test("once the title is out of sight the bar says it, and leads back to it", async () => {
    const { share: s } = await share(
      (await app.api.create({ title: "Far down", body: `# Far down\n\n${paragraphs}` })).id,
    );
    for (const width of [320, 1280]) {
      const visitor = await visit(s.path, width, 700);
      const title = visitor.getByRole("button", { name: "Far down" });
      await visitor.getByText("A line of the note.").first().waitFor();
      expect(await title.count()).toBe(0);
      await visitor.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
      await title.waitFor();
      expect(await violations(visitor)).toEqual([]);
      await title.click();
      await eventually(async () => expect(await visitor.evaluate(() => scrollY)).toBe(0));
      await title.waitFor({ state: "detached" });

      await visitor.getByRole("button", { name: "Back to top" }).click();
      expect(await visitor.evaluate(() => document.activeElement?.getAttribute("data-slot"))).toBe(
        "pad-shared",
      );
      await visitor.close();
    }
  }, 25_000);

  test("a note with no heading of its own gets its title, and one with it isn't titled twice", async () => {
    for (const body of ["Just the text.", "# Door code\n\nJust the text."]) {
      const { share: s } = await share((await app.api.create({ title: "Door code", body })).id);
      const visitor = await visit(s.path, 1280, 800);
      await visitor.getByText("Just the text.").waitFor();
      expect(await visitor.getByRole("heading", { level: 1 }).allTextContents()).toEqual([
        "Door code",
      ]);
      // Short: the footer is at the window's end, with nowhere to go back to.
      const footer = (await visitor.locator("[data-slot=pad-shared] > footer").boundingBox())!;
      expect(Math.round(footer.y + footer.height)).toBe(800);
      expect(await visitor.getByRole("button", { name: "Back to top" }).count()).toBe(0);
      await visitor.close();
    }
  });

  test("a note titled by its own first line says it once, and in the bar once it is out of sight", async () => {
    const { share: s } = await share(
      (await app.api.create({ body: `Buy milk\n\n${paragraphs}` })).id,
    );
    const visitor = await visit(s.path, 1280, 700);
    await visitor.getByText("A line of the note.").first().waitFor();
    expect(await visitor.getByText("Buy milk").count()).toBe(1);
    await visitor.evaluate(() => scrollTo(0, 600));
    await visitor.getByRole("button", { name: "Buy milk" }).waitFor();
  });

  test("above the note: how long it takes to read and how far its tasks are", async () => {
    const { share: s } = await share(
      (await app.api.create({ title: "Counted", body: "# Counted\n\n- [x] One\n- [ ] Two" })).id,
    );
    const visitor = await visit(s.path, 390, 844);
    const meta = visitor.locator("[data-slot=pad-shared-meta]");
    await meta.getByText("Updated just now").waitFor();
    await meta.getByText("1 min read").waitFor();
    await meta.getByText("1 / 2 tasks").waitFor();
  });

  // Only Chrome lets a test read the clipboard.
  testIn("chrome")(
    "a visitor copies the link and picks a theme: from the bar, and from its menu on a phone",
    async () => {
      const { share: s } = await share((await app.api.create({ title: "Bar", body: "# Bar" })).id);
      for (const width of [1280, 320]) {
        const context = await app.context(width);
        await context.grantPermissions(["clipboard-read", "clipboard-write"]);
        const visitor = await context.newPage();
        await visitor.goto(s.path);
        await visitor.getByRole("heading", { name: "Bar" }).waitFor();
        const more = visitor.getByRole("button", { name: "More actions" });
        const dark = () => visitor.evaluate(() => document.documentElement.dataset["theme"]);
        if (width === 1280) {
          expect(await more.isVisible()).toBe(false);
          await visitor.getByRole("button", { name: "Copy link" }).click();
          await visitor.getByRole("radio", { name: "Dark" }).click();
        } else {
          await more.click();
          await visitor.getByRole("menuitem", { name: "Copy link" }).click();
          await more.click();
          await visitor.getByRole("menuitemradio", { name: "Dark" }).click();
        }
        await visitor.getByText("Link copied").first().waitFor();
        expect(await visitor.evaluate(() => navigator.clipboard.readText())).toBe(visitor.url());
        expect(await dark()).toBe("dark");
      }
    },
    25_000,
  );

  test("printing starts once a phone's menu has let go of the page", async () => {
    const { share: s } = await share(
      (await app.api.create({ title: "Paper", body: `# Paper\n\n${paragraphs}` })).id,
    );
    const visitor = await (await app.context(390)).newPage();
    await visitor.addInitScript(() => {
      window.print = () => {
        const held = [document.documentElement, document.body].some(
          (el) => getComputedStyle(el).overflowY === "hidden",
        );
        document.title = `printed ${held ? "held" : "whole"} ${document.querySelectorAll("[role=menu][data-open]").length}`;
      };
    });
    await visitor.goto(s.path);
    await visitor.getByText("A line of the note.").first().waitFor();
    await visitor.getByRole("button", { name: "More actions" }).click();
    await visitor.getByRole("menuitem", { name: "Print" }).click();
    await eventually(async () => expect(await visitor.title()).toBe("printed whole 0"));
  });

  // Only Chrome makes a PDF for a test.
  testIn("chrome")(
    "on paper a long note takes every page it needs, in dark ink, without the page's controls",
    async () => {
      const { share: s } = await share(
        (await app.api.create({ title: "Paper", body: `# Paper\n\n${paragraphs}The end.` })).id,
      );
      const visitor = await visit(s.path, 1280, 800);
      await visitor.getByText("The end.").waitFor();
      await visitor.getByRole("radio", { name: "Dark" }).click();
      await visitor.emulateMedia({ media: "print" });
      expect(await visitor.locator("[data-slot=pad-shared-bar]").isVisible()).toBe(false);
      expect(await visitor.getByRole("button", { name: "Back to top" }).isVisible()).toBe(false);
      const sheet = await visitor.locator("[data-slot=pad-shared-sheet]").evaluate((el) => {
        const { borderTopWidth, color } = getComputedStyle(el);
        return { borderTopWidth, color };
      });
      expect(sheet).toEqual({ borderTopWidth: "0px", color: "rgb(28, 25, 23)" });
      const pdf = (await visitor.pdf({ format: "A4" })).toString("latin1");
      expect(pdf.match(/\/Type\s*\/Page\b/g)!.length).toBeGreaterThan(1);
    },
  );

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
        // Below the bar that stays at the top, not behind it.
        const bar = document.querySelector("[data-slot=pad-shared-bar]")!.getBoundingClientRect();
        return top >= bar.bottom && bottom <= innerHeight;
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

  const sections = ["Budget", "Déjà vu", "Trains"]
    .map((h) => `## ${h}\n\n${"A line of the note.\n\n".repeat(20)}`)
    .join("");
  const y = (what: Locator) => what.evaluate((el) => el.getBoundingClientRect().top);
  const atTop = (what: Locator) =>
    eventually(async () => {
      const top = await y(what);
      expect(top).toBeGreaterThanOrEqual(48);
      expect(top).toBeLessThan(100);
    });

  test("a link to a heading opens there, again on reload, and tells no server either part", async () => {
    const { share: s } = await share(
      (await app.api.create({ title: "Long", body: `# Long\n\n${sections}` })).id,
    );
    const visitor = await (await app.context(1280)).newPage();
    const asked: string[] = [];
    visitor.on("request", (r) => asked.push(r.url().split("#")[0]!));
    await visitor.goto(s.path);
    const heading = visitor.getByRole("heading", { name: "Déjà vu", exact: true });
    await heading.hover();
    await heading.getByRole("link", { name: "Link to Déjà vu" }).click();
    await atTop(heading);
    const address = visitor.url();
    expect(address).toEndWith(`${s.path}~deja-vu`);

    const other = await (await app.context(390)).newPage();
    await other.goto(address);
    const there = other.getByRole("heading", { name: "Déjà vu", exact: true });
    await atTop(there);
    expect(await there.evaluate((el) => el === document.activeElement)).toBe(true);
    expect(await violations(other)).toEqual([]);
    await other.reload();
    await atTop(there);
    // Another heading of the same note, typed in the address, loads nothing.
    await other.evaluate(() => Object.assign(window, { stayed: true }));
    await other.evaluate((hash) => location.assign(hash), `${s.path.slice(2)}~budget`);
    await atTop(other.getByRole("heading", { name: "Budget", exact: true }));
    expect(await other.evaluate(() => "stayed" in window)).toBe(true);
    expect(asked.filter((url) => url.includes(s.token) || url.includes("deja"))).toEqual([]);
  }, 25_000);

  test("a long note's outline: in the margin with room, behind Contents without, and never moving the sheet", async () => {
    const { share: s } = await share(
      (await app.api.create({ title: "Long", body: `# Long\n\n${sections}` })).id,
    );
    for (const width of [320, 1280, 1439, 1440, 1920]) {
      const visitor = await visit(s.path, width, 800);
      const trains = visitor.getByRole("heading", { name: "Trains", exact: true });
      await trains.waitFor();
      const outline = visitor.getByRole("navigation", { name: "On this page" });
      const contents = visitor.getByRole("button", { name: "Contents" });
      if (width >= 1440) {
        await outline.getByRole("link", { name: "Trains" }).click();
        expect(await contents.isVisible()).toBe(false);
        await outline.locator("[aria-current=location]", { hasText: "Trains" }).waitFor();
        const sheet = (await visitor.locator("[data-slot=pad-shared-sheet]").boundingBox())!;
        expect(Math.abs(sheet.x + sheet.width / 2 - width / 2)).toBeLessThanOrEqual(8);
        expect((await outline.boundingBox())!.x).toBeGreaterThan(sheet.x + sheet.width);
      } else {
        expect(await outline.isVisible()).toBe(false);
        await visitor.evaluate(() => scrollTo(0, 600));
        // By its place, as a person would: Playwright's own click scrolls the page to the bar first.
        const button = (await contents.boundingBox())!;
        await visitor.mouse.click(button.x + button.width / 2, button.y + button.height / 2);
        const list = visitor.getByRole("dialog", { name: "On this page" });
        await list.getByRole("link", { name: "Trains" }).waitFor();
        await eventually(async () =>
          expect(await list.evaluate((el) => el.contains(document.activeElement))).toBe(true),
        );
        // Opening the list, and going through it, leaves the reader where they were.
        await visitor.keyboard.press("Tab");
        await visitor.keyboard.press("Tab");
        expect(await list.locator("a:focus").count()).toBe(1);
        expect(await visitor.evaluate(() => scrollY)).toBe(600);
        expect(await violations(visitor)).toEqual([]);
        await list.getByRole("link", { name: "Trains" }).click();
        await list.waitFor({ state: "detached" });
      }
      await atTop(trains);
      await eventually(async () =>
        expect(await trains.evaluate((el) => el === document.activeElement)).toBe(true),
      );
      expect(await violations(visitor)).toEqual([]);
      await visitor.close();
    }
  }, 30_000);

  test("two headings need no outline, and an embedded note's are not the page's", async () => {
    const { share: inner } = await share(
      (
        await app.api.create({
          title: "Inner",
          body: "# Inner\n\n## One\n\n## Two",
          tags: ["inner"],
        })
      ).id,
    );
    expect(inner.path).toStartWith("/s#");
    const body = `# Few\n\n## One\n\n## Two\n\n${block("query: #inner\nlayout: grid")}`;
    const { share: s } = await share((await app.api.create({ title: "Few", body })).id);
    const visitor = await visit(s.path, 1920, 1080);
    await visitor.getByRole("link", { name: "Inner" }).waitFor();
    expect(await visitor.getByRole("navigation", { name: "On this page" }).count()).toBe(0);
    expect(await visitor.getByRole("link", { name: /^Link to/ }).count()).toBe(2);
  });

  // Only Chrome lets a test read the clipboard.
  testIn("chrome")("a visitor copies a code block as it is written", async () => {
    const code = "const a = 1;\n\nif (a) {\n  go();\n}";
    const { share: s } = await share(
      (await app.api.create({ title: "Code", body: `# Code\n\n\`\`\`js\n${code}\n\`\`\`` })).id,
    );
    for (const width of [390, 1280]) {
      const context = await app.context(width);
      await context.grantPermissions(["clipboard-read", "clipboard-write"]);
      const visitor = await context.newPage();
      await visitor.goto(s.path);
      await visitor.getByRole("button", { name: "Copy code" }).click();
      await visitor.getByText("Code copied").first().waitFor();
      expect((await visitor.evaluate(() => navigator.clipboard.readText())).trimEnd()).toBe(code);
      expect(await violations(visitor)).toEqual([]);
    }
  });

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
    // Said by the page itself, and not again by a toast over it.
    expect(await visitor.locator("[data-sonner-toast]").count()).toBe(0);
  });

  test("a proxy answering for the server doesn't tell a visitor the link is gone", async () => {
    const visitor = await (await app.context(390)).newPage();
    await visitor.route("**/api/shared/**", (route) =>
      route.fulfill({ status: 502, contentType: "text/html", body: "<h1>Bad gateway</h1>" }),
    );
    await visitor.goto("/s/any-link");
    await visitor.getByText("Can't load this note").waitFor();
    expect(await visitor.getByText("This link doesn't work").count()).toBe(0);
    expect(await visitor.getByRole("button", { name: "Copy link" }).count()).toBe(0);
  });

  test("a visitor who lost the connection asks again, and reads the note", async () => {
    const { share: s } = await share((await app.api.create({ title: "Back", body: "# Back" })).id);
    const visitor = await (await app.context(390)).newPage();
    await visitor.route("**/api/shared/**", (route) => route.abort());
    await visitor.goto(s.path);
    await visitor.getByRole("heading", { name: "You seem to be offline" }).waitFor();
    expect(await violations(visitor)).toEqual([]);
    // Asked in vain, it says why all along.
    const retry = visitor.getByRole("button", { name: "Try again" });
    await retry.click();
    await visitor.locator("[aria-busy=true]").waitFor();
    await visitor.getByRole("heading", { name: "You seem to be offline" }).waitFor();
    await visitor.locator("[aria-busy=true]").waitFor({ state: "detached" });
    await visitor.unroute("**/api/shared/**");
    await retry.click();
    await visitor.getByRole("heading", { name: "Back" }).waitFor();
  }, 25_000);

  test("while the note is on its way its sheet is there, and never the app's logo", async () => {
    const { share: s } = await share((await app.api.create({ title: "Slow", body: "# Slow" })).id);
    const visitor = await (await app.context(1280)).newPage();
    const release = Promise.withResolvers<void>();
    await visitor.route("**/api/shared/**", async (route) => {
      await release.promise;
      await route.continue();
    });
    await visitor.goto(s.path);
    await visitor.locator("[data-slot=pad-shared-sheet] [data-slot=pad-skeleton]").waitFor();
    expect(await visitor.locator("#boot").count()).toBe(0);
    release.resolve();
    await visitor.getByRole("heading", { name: "Slow" }).waitFor();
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

  test("the owner reads that a visitor sees no text, and where it says what to check", async () => {
    await app.api.create({
      title: "Hidden text",
      body: '```pad-stat\nquery = "#a"\n    ```\n\nhello',
    });
    await app.api.create({ title: "Shown text", body: "hello" });
    const page = await app.open();
    const dialog = page.getByRole("dialog");
    const notice = dialog.getByText("sees none of this note's text");
    const openShare = async (title: string) => {
      await page.goto("/notes");
      await openNote(page, title);
      await page.getByRole("button", { name: "Share", exact: true }).click();
      // What the server says of the note is there once a link can be made.
      const make = dialog.getByRole("button", { name: "Create link" });
      await eventually(async () => expect(await make.isEnabled()).toBe(true));
    };
    await openShare("Shown text");
    expect(await notice.count()).toBe(0);
    await page.keyboard.press("Escape");
    await openShare("Hidden text");
    await notice.waitFor();
    await page.setViewportSize({ width: 320, height: 568 });
    const wide = () => document.documentElement.scrollWidth > window.innerWidth;
    expect(await page.evaluate(wide)).toBe(false);
    // On a screen too low for all of it, the button can still be reached.
    await page.setViewportSize({ width: 320, height: 300 });
    // The dialog takes its new height a moment after the window does.
    await eventually(async () => expect((await dialog.boundingBox())!.height).toBeLessThan(300));
    const make = dialog.getByRole("button", { name: "Create link" });
    await make.scrollIntoViewIfNeeded();
    const box = (await make.boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(300);
    await dialog.getByRole("link", { name: "See what to check" }).click();
    await page.getByRole("heading", { name: "Sharing a note", exact: true }).waitFor();
    await page.getByText("The fence that closes a block").waitFor();
    await dialog.waitFor({ state: "detached" });
  }, 25_000);

  test("the notes it links to are shared with it later, and then not, its own link the same", async () => {
    await app.api.create({ title: "Later linked", body: "linked text" });
    await app.api.create({ title: "Later hub", body: "See [[Later linked]]" });
    const page = await app.open();
    await openNote(page, "Later hub");
    await page.getByRole("button", { name: "Share", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("checkbox").click();
    await dialog.getByRole("button", { name: "Create link" }).click();
    const link = dialog.getByRole("textbox", { name: "Link" });
    await link.waitFor();
    const url = await link.inputValue();
    const only = dialog.getByRole("button", { name: "Share only this note" });
    expect(await only.count()).toBe(0);
    await dialog.getByRole("button", { name: "Share them too" }).click();
    // Links that may have been sent end for good, so it asks.
    const asked = page.getByRole("alertdialog");
    await only.click();
    await asked.getByText("1 other note's link stops working").waitFor();
    await asked.getByRole("button", { name: "Cancel" }).click();
    await asked.waitFor({ state: "detached" });
    await dialog.getByText("1 other note is shared because this one is.").waitFor();
    await only.click();
    await asked.getByRole("button", { name: "Share only this note" }).click();
    await dialog.getByRole("button", { name: "Share them too" }).waitFor();
    await only.waitFor({ state: "detached" });
    expect(await link.inputValue()).toBe(url);

    // The same from the list of links.
    await page.goto("/shared");
    const row = page.getByText("with Later hub");
    const edit = page.getByRole("button", { name: 'Edit the link of "Later hub"' });
    await edit.click();
    await dialog.getByRole("button", { name: "Share them too" }).click();
    await row.waitFor();
    await only.click();
    await asked.getByRole("button", { name: "Share only this note" }).click();
    await row.waitFor({ state: "detached" });
    expect(await link.inputValue()).toBe(url);
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "detached" });
    expect(await edit.evaluate((button) => button === document.activeElement)).toBe(true);
  }, 25_000);

  test("what a visitor sees is told of what was just typed, not of what was saved before", async () => {
    const body = '```pad-stat\nquery = "#a"\n    ```\n\nhello';
    await app.api.create({ title: "Being fixed", body });
    const stuck = await app.api.create({ title: "Never saved", body: "old" });
    const page = await app.open();
    // Another note's save, which the server refuses, waits all along.
    await page.route(`**/api/notes/${stuck.id}`, (route) =>
      route.request().method() === "GET"
        ? route.fallback()
        : route.fulfill({ status: 400, json: { error: "invalidBody", message: "Refused" } }),
    );
    await openNote(page, "Never saved");
    await page.getByRole("tab", { name: "Write" }).click();
    const refused = page.waitForResponse((res) => res.status() === 400);
    await page.getByRole("textbox", { name: "Body" }).fill("new");
    await refused;
    await page.goto("/notes");
    await openNote(page, "Being fixed");
    const open = page.getByRole("button", { name: "Share", exact: true });
    const notice = page.getByText("sees none of this note's text");
    await open.click();
    await notice.waitFor();
    await page.keyboard.press("Escape");
    await page.getByRole("tab", { name: "Write" }).click();
    // Saved only after the dialog has read what a visitor gets, as on a slow connection.
    const { promise: read, resolve: hasRead } = Promise.withResolvers<void>();
    await page.route(/\/api\/notes\/[^/]+$/, async (route) => {
      if (route.request().method() !== "GET" && !route.request().url().includes(stuck.id))
        await read;
      await route.fallback();
    });
    await page.getByRole("textbox", { name: "Body" }).fill("hello");
    const answered = page.waitForResponse(/\/share\?/);
    await open.click();
    await answered;
    await notice.waitFor();
    // Read again once it is saved: until there is an answer, what is shown stays and can be used.
    const { promise: seen, resolve: hasSeen } = Promise.withResolvers<void>();
    await page.route(/\/share\?/, async (route) => {
      await seen;
      if (down) await route.fulfill({ status: 500, json: { error: "internal", message: "No" } });
      else await route.fallback();
    });
    let down = true;
    const again = page.waitForRequest(/\/share\?/);
    hasRead();
    await again;
    expect(await notice.isVisible()).toBe(true);
    expect(await page.getByRole("button", { name: "Create link" }).isEnabled()).toBe(true);
    const failed = page.waitForResponse(/\/share\?/);
    hasSeen();
    await failed;
    expect(await notice.isVisible()).toBe(true);
    down = false;
    await notice.waitFor({ state: "detached" });
  }, 25_000);

  test("a link can be ended when what the dialog says of its note can't be read", async () => {
    const note = await app.api.create({ title: "Must end", body: "text" });
    await share(note.id);
    const page = await app.open(1280, "/shared");
    await page.route(/\/share\?/, (route) =>
      route.fulfill({ status: 500, json: { error: "internal", message: "No" } }),
    );
    const edit = page.getByRole("button", { name: 'Edit the link of "Must end"' });
    await edit.click();
    await page.getByRole("dialog").getByRole("button", { name: "Stop sharing" }).click();
    await edit.waitFor({ state: "detached" });
  }, 25_000);

  test("a question about a link goes once the link is being ended, and changes nothing", async () => {
    await app.api.create({ title: "Brought along", body: "x" });
    const note = await app.api.create({ title: "Ends at once", body: "See [[Brought along]]" });
    const link = { address: "standard", links: true };
    for (const asks of ["Link previews", "Share only this note"]) {
      await app.call("POST", `/api/notes/${note.id}/share`, link);
      const page = await app.open(1280, "/shared");
      const sent: string[] = [];
      const ending = Promise.withResolvers<void>();
      await page.route(/\/share(\/\w+)?$/, async (route) => {
        const request = route.request();
        sent.push(`${request.method()} ${new URL(request.url()).pathname.split("/").at(-1)}`);
        await ending.promise;
        await route.continue();
      });
      await page.getByRole("button", { name: 'Edit the link of "Ends at once"' }).click();
      const dialog = page.getByRole("dialog");
      const ask = dialog.getByRole(asks === "Link previews" ? "switch" : "button", {
        name: new RegExp(`^${asks}`),
      });
      await ask.waitFor();
      // Both before the question covers the dialog, as a quick second click can.
      const stop = await dialog.getByRole("button", { name: "Stop sharing" }).elementHandle();
      await ask.evaluate((el, end) => {
        (el as HTMLElement).click();
        (end as HTMLElement).click();
      }, stop);
      await eventually(async () => expect(sent).toEqual(["DELETE share"]));
      await page.getByRole("alertdialog").waitFor({ state: "detached" });
      ending.resolve();
      await dialog.waitFor({ state: "detached" });
      expect(sent).toEqual(["DELETE share"]);
    }
  }, 25_000);

  test("what a link would share can't be read: the dialog says so, and asks again", async () => {
    const note = await app.api.create({ title: "Unread", body: "text" });
    const page = await app.open(1280, `/notes/${note.id}`);
    const preview = /\/share\?/;
    await page.route(preview, (route) =>
      route.fulfill({ status: 500, json: { error: "internal", message: "No" } }),
    );
    await page.getByRole("button", { name: "Share", exact: true }).click();
    const dialog = page.getByRole("dialog");
    const notice = dialog.locator("[data-slot=pad-failed-notice]");
    await notice.waitFor();
    const create = dialog.getByRole("button", { name: "Create link" });
    expect(await create.isDisabled()).toBe(true);
    expect(await violations(page)).toEqual([]);
    await page.unroute(preview);
    await notice.getByRole("button", { name: "Retry" }).click();
    await notice.waitFor({ state: "detached" });
    expect(await create.isEnabled()).toBe(true);
  }, 25_000);

  test("the dialog says nothing failed while it loads, though another read of the page has", async () => {
    const note = await app.api.create({ title: "Only slow", body: "text" });
    const context = await app.context(1280);
    const page = await context.newPage();
    await page.goto(`/notes/${note.id}`);
    await page.getByRole("button", { name: "Share", exact: true }).waitFor();
    await failing(context, /\/api\/(?!session|health|.*\/share\?)/);
    await poll(page);
    const notice = page.locator("[data-slot=pad-failed-notice]");
    await notice.waitFor();
    const answer = Promise.withResolvers<void>();
    await page.route(/\/share\?/, async (route) => {
      await answer.promise;
      await route.continue();
    });
    await page.getByRole("button", { name: "Share", exact: true }).click();
    const dialog = page.getByRole("dialog");
    const create = dialog.getByRole("button", { name: "Create link" });
    await create.waitFor();
    // The page's own, behind the dialog.
    expect(await notice.count()).toBe(1);
    answer.resolve();
    await eventually(async () => expect(await create.isEnabled()).toBe(true));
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

  test("the owner keeps an older link as it is, and turns link previews off for a new one", async () => {
    const note = await app.api.create({ title: "Kept link", body: "# Kept link" });
    const { share: s } = await share(note.id);
    await app.server.run(
      Effect.flatMap(
        SqlClient.SqlClient,
        (sql) => sql`UPDATE shares SET options = '{}' WHERE note_id = ${note.id}`,
      ),
    );
    const page = await app.open(320, "/shared");
    const row = page.getByRole("listitem").filter({ hasText: "Kept link" });
    await row.getByRole("button", { name: 'Keep the link of "Kept link"' }).click();
    await row.getByText("Link previews", { exact: true }).waitFor();
    expect(await row.getByRole("button", { name: /^(Keep|Renew)/ }).count()).toBe(0);
    expect(await row.getByRole("link").getAttribute("href")).toBe(`/s/${s.token}`);
    expect(await violations(page)).toEqual([]);

    await page.goto(`/notes/${note.id}`);
    await page.getByRole("button", { name: "More actions" }).first().click();
    await page.getByRole("menuitem", { name: /^Share/ }).click();
    const dialog = page.getByRole("dialog", { name: 'Share "Kept link"' });
    const previews = dialog.getByRole("switch", { name: /^Link previews/ });
    await eventually(async () => expect(await previews.isChecked()).toBe(true));
    expect(await violations(page)).toEqual([]);
    await previews.click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Turn off" }).click();
    await eventually(async () => expect(await previews.isChecked()).toBe(false));
    expect(await dialog.getByRole("textbox", { name: "Link" }).inputValue()).toMatch(/\/s#/);

    const visitor = await (await app.context()).newPage();
    await visitor.goto(`/s/${s.token}`);
    await visitor.getByRole("heading", { name: "This link doesn't work" }).waitFor();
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
