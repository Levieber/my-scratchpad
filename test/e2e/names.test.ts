// Every control's accessible name tells it apart from the others in its row, or its region when it
// isn't in a row, so a screen reader or an agent can say which one it means: on the list, grid,
// table, board and pages, with a note's menu open, read from Chrome's accessibility tree.
import { expect } from "bun:test";

import { sameNames } from "@test/e2e/a11y";
import { hiddenPages, openHistory, openPages, openRail, openSession } from "@test/e2e/steps";
import { describeE2E, test, useApp } from "@test/e2e/support";

describeE2E("accessible names", () => {
  const app = useApp();

  test("the check finds two controls named alike in a row", async () => {
    const page = await (await app.context()).newPage();
    await page.setContent(
      "<ul><li><button>Open</button><button>Open</button></li><li><button>Open</button></li></ul>",
    );
    expect(await sameNames(page)).toEqual(['listitem "" has 2 × button "Open"']);
  });

  for (const layout of ["list", "grid", "table", "board", "pages"])
    test(`${layout}: each control in a row or region has a name of its own`, async () => {
      const tag = `names-${layout}`;
      const [parent] = await Promise.all([
        app.api.create({
          title: `Parent ${layout}`,
          body: "- [ ] one\n- [x] two",
          tags: [tag, "status:todo", "shared-tag"],
        }),
        app.api.create({ title: `Third ${layout}`, body: "y", tags: [tag, "reference"] }),
      ]);
      await app.api.create({
        title: `Child ${layout}`,
        body: "x",
        tags: [tag, "status:doing", "shared-tag"],
        parent_id: parent.id,
      });
      const page = await app.open(1280, `/?q=%23${tag}&layout=${layout}`);
      await page.getByText(`Third ${layout}`, { exact: true }).first().waitFor();
      expect(await sameNames(page)).toEqual([]);

      await page
        .getByRole("button", { name: `Options for "Parent ${layout}"` })
        .first()
        .click();
      await page.getByRole("menu").waitFor();
      expect(await sameNames(page)).toEqual([]);
    });

  test("the rail: its groups' headings and each busy page's View all have names of their own", async () => {
    const hubs = [];
    for (const title of ["First hub", "Second hub"]) {
      const hub = await app.api.create({ title });
      hubs.push(hub);
      for (let i = 10; i < 22; i++)
        await app.api.create({ title: `${title} ${i}`, parent_id: hub.id });
    }
    const page = await app.open(1280);
    const shown = await openRail(page);
    await openPages(
      shown,
      hubs.map((h) => h.title),
    );
    for (const { title } of hubs)
      await shown.getByRole("link", { name: `View all 12 in ${title} →` }).waitFor();
    expect(await sameNames(page)).toEqual([]);

    for (const name of ["Views", "Pages"])
      await shown.getByRole("button", { name, exact: true }).click();
    await shown.getByRole("link", { name: hubs[0]!.title, exact: true }).waitFor({
      state: "detached",
    });
    expect(await sameNames(page)).toEqual([]);
  });

  test("the Space picker, and a hub's subpages and links, each list shown whole", async () => {
    const hub = await app.api.create({ title: "Named hub", tags: ["kind:space"] });
    for (let i = 0; i < 10; i++) {
      const space = await app.api.create({ title: `Named space ${i}`, tags: ["kind:space"] });
      await app.api.create({ title: `In ${i}`, tags: ["named"], parent_id: space.id });
      await app.api.create({
        title: `Under ${i}`,
        body: "Part of [[Named hub]]",
        parent_id: hub.id,
      });
    }
    const page = await app.open(1280, "/notes?q=%23named");
    await page.getByRole("button", { name: /^Space/ }).click();
    await page.getByRole("dialog", { name: "Pick a Space" }).waitFor();
    expect(await sameNames(page)).toEqual([]);

    await page.goto(`/notes?note=${hub.id}`);
    for (const name of ["Subpages", "Linked from"])
      await page
        .getByRole("navigation", { name, exact: true })
        .getByRole("button", { name: "Show all 10" })
        .click();
    expect(await sameNames(page)).toEqual([]);

    await page.getByRole("tab", { name: "Write" }).click();
    await page.getByLabel("Body").click();
    await page.keyboard.type("[[In ");
    await page.getByRole("listbox", { name: "Link to a note" }).waitFor();
    expect(await sameNames(page)).toEqual([]);
    await page.getByRole("button", { name: "Browse all…" }).click();
    await page.getByRole("dialog", { name: "Link to note" }).waitFor();
    expect(await sameNames(page)).toEqual([]);
  });

  test("a deep note and its History: the menu of the pages its breadcrumbs hide included", async () => {
    const deep = await app.api.chain(["Names one", "Names two", "Names three", "Names four"]);
    const page = await app.open(1280, `/?note=${deep.id}`);
    for (const screen of ["note", "history"]) {
      if (screen === "history") await openHistory(page);
      await hiddenPages(page).waitFor();
      expect({ screen, problems: await sameNames(page) }).toEqual({ screen, problems: [] });
      await hiddenPages(page).click();
      await page.getByRole("menu").waitFor();
      expect({ screen, problems: await sameNames(page) }).toEqual({ screen, problems: [] });
      await page.keyboard.press("Escape");
      await page.getByRole("menu").waitFor({ state: "detached" });
    }
  });

  test("Home, Agents, Shared, Trash, Settings and public /s/:token: each control has a unique name", async () => {
    const [a, b, c, d] = await Promise.all([
      app.api.create({
        title: "Shared alpha",
        body: "# Shared alpha\n\n- [x] One\n- [ ] Two",
        tags: ["kind:space"],
      }),
      app.api.create({ title: "Shared beta", body: "# Shared beta", tags: ["kind:space"] }),
      app.api.create({ title: "Deleted alpha", body: "a" }),
      app.api.create({ title: "Deleted beta", body: "b" }),
    ]);
    const [{ share }] = await Promise.all([app.api.share(a.id), app.api.share(b.id)]);
    await Promise.all([
      fetch(new URL(`/api/notes/${c.id}`, app.server.url), { method: "DELETE" }),
      fetch(new URL(`/api/notes/${d.id}`, app.server.url), { method: "DELETE" }),
    ]);

    const page = await app.open(1280, "/");
    await page.getByRole("heading", { level: 1, name: "Home" }).waitFor();
    await page.getByRole("link", { name: "Shared alpha" }).waitFor();
    expect(await sameNames(page)).toEqual([]);

    // Two edits by one agent of one note, close enough to be in one session, told apart.
    await app.api.update(a.id, { body: "# Shared alpha\n\none" }, "other-agent");
    await app.api.update(a.id, { body: "# Shared alpha\n\ntwo" });
    await app.api.update(a.id, { body: "# Shared alpha\n\nthree" }, "other-agent");
    await page.goto("/agents");
    await openSession(page, "other-agent");
    await page.getByRole("button", { name: 'Revert Edited "Shared alpha" (2 of 2)' }).waitFor();
    expect(await sameNames(page)).toEqual([]);

    await page.goto("/shared");
    await page.getByRole("button", { name: "Shared alpha", exact: true }).waitFor();
    expect(await sameNames(page)).toEqual([]);

    await page.goto("/trash");
    await page.getByText("Deleted alpha").waitFor();
    expect(await sameNames(page)).toEqual([]);

    await page.goto("/settings");
    await page.getByRole("heading", { name: "About" }).waitFor();
    expect(await sameNames(page)).toEqual([]);

    const visitor = await (await app.context(1280)).newPage();
    await visitor.goto(share.path);
    await visitor.getByRole("heading", { name: "Shared alpha" }).waitFor();
    expect(await sameNames(visitor)).toEqual([]);
  }, 25_000);

  test("merge conflicts: banner, multiple cards with long sides, and Write view segments all have unique names", async () => {
    const longSide = Array.from({ length: 8 }, (_, i) => `- [ ] Item ${i + 1}`).join("\n");
    const note = await app.api.create(
      {
        title: "Named conflicts",
        body: [
          "Intro text.",
          "",
          "<<<<<<< your edit",
          longSide,
          "=======",
          longSide,
          ">>>>>>> saved elsewhere (maria)",
          "",
          "Middle text.",
          "",
          "<<<<<<< your edit",
          "Option A",
          "=======",
          "Option B",
          ">>>>>>> saved elsewhere",
          "",
          "End text.",
        ].join("\n"),
      },
      "maria",
    );
    const page = await app.open(1280, `/?note=${note.id}`);
    await page.getByRole("region", { name: "Conflict 1 of 2" }).waitFor();
    expect(await sameNames(page)).toEqual([]);

    await page.getByRole("tab", { name: "Write" }).click();
    await page
      .getByRole("region", { name: "Conflict 1 of 2" })
      .getByRole("button", { name: "Raw" })
      .click();
    await page.getByLabel("Raw markdown for conflict 1").waitFor();
    expect(await sameNames(page)).toEqual([]);
  });
});
