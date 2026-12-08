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
});
