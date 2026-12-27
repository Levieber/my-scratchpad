// The Agents page: what agents change, in sessions, marked reviewed and undone.
import { beforeEach, expect } from "bun:test";

import { openSession, rail } from "@test/e2e/steps";
import { describeE2E, eventually, openNote, test, useApp, violations } from "@test/e2e/support";
import type { Page } from "playwright-core";

import type { ActivityEntry } from "@/modules/activity/domain/activity";
import type { Note, View } from "@/shared/domain/domain";

describeE2E("agents", () => {
  const app = useApp();

  // Each test starts with every change reviewed: what is unreviewed on the page is its own.
  beforeEach(async () => {
    const left = await app.call<ActivityEntry[]>("GET", "/api/activity?reviewed=false&limit=500");
    if (left.length)
      await app.call("POST", "/api/activity/reviewed", { ids: left.map((e) => e.id) });
  });

  const count = (page: Page) =>
    rail(page)
      .getByRole("link", { name: "Agents" })
      .locator("[data-slot=pad-rail-count]")
      .textContent();
  const sessions = (page: Page, author: string) =>
    page.getByRole("button", { name: new RegExp(`^${author} `) });
  const changes = (page: Page, author: string) =>
    page.getByRole("list", { name: `Changes by ${author}` });
  const written = (title: string) =>
    app.call<Note>("POST", "/api/notes", { title, body: "one\ntwo\nthree" }, "human");

  test("a session opens to its changes, marked reviewed one at a time, then whole", async () => {
    const note = await written("Reviewed plan");
    await app.api.update(note.id, { body: "one\n2\nthree" }, "ann");
    await app.call("PUT", `/api/pins/${note.id}`, undefined, "ann");
    const page = await app.open(1280, "/agents");
    await eventually(async () => expect(await count(page)).toBe("2"));
    expect(await page.title()).toBe("Agents · Scratchpad");
    await page.getByRole("heading", { name: "Today · 1 unreviewed session" }).waitFor();

    await openSession(page, "ann");
    const diff = page.getByRole("figure", { name: 'Changes to the text: Edited "Reviewed plan"' });
    await diff.locator("[data-diff=del]").getByText("two").waitFor();
    await diff.locator("[data-diff=add]").getByText("2", { exact: true }).last().waitFor();

    await page.getByRole("button", { name: 'Mark Pinned "Reviewed plan" reviewed' }).click();
    await changes(page, "ann").getByText("Reviewed", { exact: true }).waitFor();
    await eventually(async () => expect(await count(page)).toBe("1"));
    // Still open, as something in it isn't reviewed.
    await diff.waitFor();

    await page.getByRole("button", { name: "Mark session reviewed" }).click();
    await page.getByText("All reviewed").waitFor();
    expect(await sessions(page, "ann").count()).toBe(0);
    await eventually(async () => expect(await count(page)).toBe("0"));

    await page.getByRole("button", { name: "Show reviewed" }).click();
    await sessions(page, "ann").first().waitFor();
    expect(await page.getByRole("button", { name: "Mark session reviewed" }).count()).toBe(0);
    await page.getByRole("button", { name: "Show reviewed" }).click();
    await sessions(page, "ann").first().waitFor({ state: "detached" });
  });

  test("one author's changes from two places are two sessions, each saying where from", async () => {
    const note = await written("Two places");
    const long = "a-program-with-a-name-as-long-as-allowed";
    const append = (client: string, caller: string, model?: string) =>
      fetch(new URL(`/api/notes/${note.id}/append`, app.server.url), {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-pad-author": "claude",
          "x-pad-client": client,
          "x-pad-caller": caller,
          ...(model && { "x-pad-model": model }),
        },
        body: JSON.stringify({ text: `from ${caller}` }),
      });
    await append("mcp", "claude-code", "claude-opus-5-5");
    await append("pad", "claude-code");
    await append("mcp", long);
    const page = await app.open(320, "/agents");
    await eventually(async () => expect(await sessions(page, "claude").count()).toBe(3));
    await page.getByText("via mcp · claude-code · claude-opus-5-5").waitFor();
    await page.getByText("via pad · claude-code").waitFor();
    await page.getByText(`via mcp · ${long}`).waitFor();
    // Told whole, inside its card.
    const outside = await page.getByText(/ via /).evaluateAll((all) =>
      all.flatMap((via) => {
        const words = document.createRange();
        words.selectNodeContents(via);
        const card = via.closest("li")!.getBoundingClientRect();
        return words.getBoundingClientRect().right > card.right ? [via.textContent] : [];
      }),
    );
    expect(outside).toEqual([]);
    expect(await violations(page)).toEqual([]);
  });

  test("Revert session undoes it; one change is undone alone", async () => {
    const note = await written("Reverted plan");
    await app.api.update(note.id, { body: "theirs" }, "ben");
    const made = await app.call<Note>("POST", "/api/notes", { title: "Ben's own" }, "ben");
    await app.call("PUT", `/api/pins/${note.id}`, undefined, "ben");
    const page = await app.open(1280, "/agents");
    await openSession(page, "ben");
    await page.getByRole("button", { name: 'Revert Pinned "Reverted plan"' }).click();
    await page.getByText("1 change reverted.").waitFor();
    const pins = await app.call<Note[]>("GET", "/api/pins");
    expect(pins.map((n) => n.id)).not.toContain(note.id);
    expect((await app.api.get(note.id)).body).toBe("theirs");

    await page.getByRole("button", { name: "Revert session" }).click();
    await page.getByText("All reviewed").waitFor();
    expect((await app.api.get(note.id)).body).toBe("one\ntwo\nthree");
    const trash = await app.call("GET", "/api/trash");
    expect(trash.notes.map((n: Note) => n.id)).toContain(made.id);
  });

  test("a note edited after the agent is left as it is, with the agent's diff, and the rest reverted", async () => {
    const [mine, other] = [await written("My plan"), await written("Other plan")];
    await app.api.update(mine.id, { body: "one\nagent\nthree" }, "cleo");
    await app.api.update(other.id, { body: "agent" }, "cleo");
    await app.api.update(mine.id, { body: "one\nagent\nthree\nme" }, "human");
    await app.call("POST", "/api/notes", { title: "Unrelated" }, "cy");
    const page = await app.open(1280, "/agents");
    const revert = (author: string) =>
      page
        .getByRole("listitem")
        .filter({ has: sessions(page, author) })
        .getByRole("button", { name: "Revert session" })
        .click();
    await revert("cleo");
    const left = page.getByRole("region", { name: "Needs a hand · 1" });
    await left
      .getByText("1 change reverted. 1 change was left untouched, to undo by hand.")
      .waitFor();
    await left.getByText(/Changed by you .* after cleo's change/).waitFor();
    await left
      .getByRole("figure", { name: 'Changes to the text: Edited "My plan"' })
      .locator("[data-diff=add]")
      .getByText("agent")
      .waitFor();
    expect((await app.api.get(mine.id)).body).toBe("one\nagent\nthree\nme");
    expect((await app.api.get(other.id)).body).toBe("one\ntwo\nthree");
    await eventually(async () => expect(await count(page)).toBe("2"));

    // Reverting something else, whole, doesn't make it done.
    await revert("cy");
    await eventually(async () => expect(await count(page)).toBe("1"));
    await left.waitFor();

    // Gone to undo it, and back: it still says what.
    await left.getByRole("button", { name: "Open note" }).click();
    await page.getByPlaceholder("Title").waitFor();
    await page.goBack();
    await left.waitFor();
    await left.getByRole("button", { name: "Dismiss" }).click();
    await left.waitFor({ state: "detached" });
  });

  test("what is being typed counts as a later edit", async () => {
    const note = await written("Typed in");
    await app.api.update(note.id, { body: "theirs" }, "dan");
    const page = await app.open(1280);
    await openNote(page, "Typed in");
    await page.getByPlaceholder("Title").fill("Typed in by me");
    await rail(page).getByRole("link", { name: "Agents" }).click();
    await page.getByRole("button", { name: "Revert session" }).click();
    await page.getByRole("region", { name: "Needs a hand · 1" }).waitFor();
    expect(await app.api.get(note.id)).toMatchObject({ title: "Typed in by me", body: "theirs" });
  });

  test("filters by agent and by note", async () => {
    const note = await written("Filtered plan");
    await app.api.update(note.id, { body: "eve's" }, "eve");
    await app.call("POST", "/api/notes", { title: "Eve's other" }, "eve");
    await app.call("POST", "/api/notes", { title: "Fay's note" }, "fay");
    const page = await app.open(1280, "/agents");
    await sessions(page, "fay").waitFor();
    const agent = page.getByRole("button", { name: /^Agent:/ });
    // More agents than fit a track, from the tests before: a picker then.
    if (await agent.count()) {
      await agent.click();
      await page.getByRole("dialog").getByRole("radio", { name: "eve" }).click();
    } else await page.getByRole("radio", { name: "eve" }).click();
    await sessions(page, "fay").waitFor({ state: "detached" });
    await sessions(page, "eve").getByText("2 changes").waitFor();

    await page.getByRole("button", { name: /^Note:/ }).click();
    await page.getByRole("searchbox", { name: "Find a note or view" }).fill("filtered");
    await page.keyboard.press("Enter");
    await sessions(page, "eve").getByText("1 change").waitFor();
  });

  test("a view's settings before and after, a move, and what can't be undone", async () => {
    const view = await app.call<View>(
      "POST",
      "/api/views",
      { name: "Gil's view", query: "#todo", layout: "list" },
      "human",
    );
    const [under, top, gone] = [
      await written("Moved note"),
      await written("Top page"),
      await written("Gone note"),
    ];
    await app.call("PATCH", `/api/views/${view.id}`, { layout: "board" }, "gil");
    await app.api.update(under.id, { parent_id: top.id }, "gil");
    await app.call("DELETE", `/api/notes/${gone.id}`, undefined, "human");
    await app.call("DELETE", `/api/trash/notes/${gone.id}`, undefined, "gil");
    const page = await app.open(1280, "/agents");
    await openSession(page, "gil");
    const list = changes(page, "gil");
    await list.getByText("layout: list → board").waitFor();
    await list.getByText("page: the top → Top page").waitFor();
    const purge = list.getByRole("listitem").filter({ hasText: "Deleted a note for good" });
    await purge.getByText(/can't be reverted.*Back up and restore/).waitFor();
    expect(await purge.getByRole("button", { name: /^Revert/ }).count()).toBe(0);
  });

  test("a session longer than is read at a time is there whole", async () => {
    // In batches: 505 connections opened at once overflow a listen backlog (macOS keeps 128),
    // and the ones it drops are reset before the server sees them.
    for (let start = 0; start < 505; start += 50)
      await Promise.all(
        Array.from({ length: Math.min(50, 505 - start) }, (_, i) =>
          app.call("POST", "/api/notes", { title: `Bulk ${start + i}`, body: "bulk" }, "jo"),
        ),
      );
    for (const offset of [0, 500]) {
      const some = await app.call<ActivityEntry[]>(
        "GET",
        `/api/activity?author=jo&limit=500&offset=${offset}`,
      );
      await app.call("POST", "/api/activity/reviewed", { ids: some.map((e) => e.id) });
    }
    const page = await app.open(1280, "/agents");
    await page.getByRole("button", { name: "Show reviewed" }).click();
    await sessions(page, "jo").getByText("505 changes").waitFor();
  });

  test("offline, nothing is reviewed or undone", async () => {
    await app.call("POST", "/api/notes", { title: "Offline note" }, "hal");
    const page = await app.open(1280, "/agents");
    await sessions(page, "hal").waitFor();
    await page.route("**/api/**", (route) => route.abort());
    await page.getByText("Reviewing needs the server.").waitFor();
    expect(await page.getByRole("button", { name: "Revert session" }).isDisabled()).toBe(true);
    expect(await page.getByRole("button", { name: "Mark session reviewed" }).isDisabled()).toBe(
      true,
    );
  });

  test("a session and a change draw review and revert alike, and both are on a right-click too", async () => {
    const note = await written("Menu plan");
    await app.api.update(note.id, { body: "one\n2\nthree" }, "kim");
    const page = await app.open(1280, "/agents");
    await openSession(page, "kim");
    const look = (locator: ReturnType<Page["locator"]>) =>
      locator.evaluate((el) => {
        const s = getComputedStyle(el);
        return [s.height, s.borderTopWidth, s.backgroundColor, s.color, s.fontSize].join("|");
      });
    const session = page.getByRole("button", { name: "Mark session reviewed" });
    const one = page.getByRole("button", { name: 'Mark Edited "Menu plan" reviewed' });
    expect(await look(session)).toBe(await look(one));
    expect(await look(page.getByRole("button", { name: "Revert session" }))).toBe(
      await look(page.getByRole("button", { name: 'Revert Edited "Menu plan"' })),
    );

    // A right-click on the change offers both actions; choosing one does it.
    await changes(page, "kim").getByRole("listitem").first().click({ button: "right" });
    await page.getByRole("menuitem", { name: "Revert" }).waitFor();
    await page.getByRole("menuitem", { name: "Mark reviewed" }).click();
    // Its only change, so the session has nothing left to review.
    await eventually(async () => expect(await count(page)).toBe("0"));
  });

  for (const width of [320, 390, 720, 721, 1280, 2560])
    test(`at ${width} px a session and its diff take the page's width, under a still header`, async () => {
      const note = await written(`A plan with rather a long title for ${width} px`);
      await app.api.update(
        note.id,
        { body: `${"long ".repeat(60)}\n${"x".repeat(300)}\n${"line\n".repeat(40)}` },
        "ida",
      );
      const page = await app.open(width, "/agents");
      await openSession(page, "ida");
      const figure = page.getByRole("figure").first();
      await figure.waitFor();
      expect(await violations(page)).toEqual([]);
      const at = async (selector: string) => (await page.locator(selector).first().boundingBox())!;
      const column = await at("[data-slot=pad-page-section]");
      const body = await at("[data-slot=pad-page-body]");
      const diff = (await figure.boundingBox())!;
      // The whole canvas but its gutters, and the diff all of the card but its padding.
      expect(body.width - column.width).toBeLessThanOrEqual(60);
      expect(column.width - diff.width).toBeLessThanOrEqual(32);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);

      const header = async () => [
        (await at("[data-slot=pad-page-header]")).y,
        (await at("[data-slot=pad-page-toolbar]")).y,
        (await at("[data-slot=pad-page-toolbar]")).height,
      ];
      const before = await header();
      await page.locator("[data-slot=pad-page-body]").evaluate((el) => el.scrollTo(0, 300));
      await page.getByRole("button", { name: "Show reviewed" }).click();
      expect(await header()).toEqual(before);
    });
});
