// Every control's accessible name tells it apart from the others in its row, or its region when it
// isn't in a row, so a screen reader or an agent can say which one it means: on the list, grid,
// table, board and pages, with a note's menu open, read from Chrome's accessibility tree.
import { expect, test } from "bun:test";

import { sameNames } from "@test/e2e/a11y";
import { describeE2E, useApp } from "@test/e2e/support";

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
        app.api.create({ title: `Third ${layout}`, body: "y", tags: [tag], kind: "reference" }),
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

  test("Home, Shared, Trash, Settings and public /s/:token: each control has a unique name", async () => {
    const [a, b, c, d] = await Promise.all([
      app.api.create({
        title: "Shared alpha",
        body: "# Shared alpha\n\n- [x] One\n- [ ] Two",
        tags: ["space"],
      }),
      app.api.create({ title: "Shared beta", body: "# Shared beta", tags: ["space"] }),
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

    await page.goto("/shared");
    await page.getByRole("button", { name: "Shared alpha", exact: true }).waitFor();
    expect(await sameNames(page)).toEqual([]);

    await page.goto("/trash");
    await page.getByText("Deleted alpha").waitFor();
    expect(await sameNames(page)).toEqual([]);

    await page.goto("/settings");
    await page.getByRole("heading", { name: "Data" }).waitFor();
    expect(await sameNames(page)).toEqual([]);

    const visitor = await (await app.context(1280)).newPage();
    await visitor.goto(share.path);
    await visitor.getByRole("heading", { name: "Shared alpha" }).waitFor();
    expect(await sameNames(visitor)).toEqual([]);
  }, 25_000);
});
