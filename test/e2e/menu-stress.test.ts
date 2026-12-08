// Trial (#90): the two menu races the suite works around for Base UI, written the naive way, with
// no wait between a close and the next open, or between an open and the first arrow key. Run many
// times against each menu library to compare how often they fail.
import { expect, test } from "bun:test";

import { describeE2E, eventually, useApp } from "@test/e2e/support";

describeE2E("menu stress", () => {
  const app = useApp();

  test("reopened while it closes, the note's menu still runs the item chosen", async () => {
    const note = await app.api.create({ title: "Reopen race", body: "x" });
    const page = await app.open(1280);
    const options = page.getByRole("button", { name: 'Options for "Reopen race"' }).first();
    await options.click();
    await page.getByRole("menuitem", { name: "Pin" }).waitFor();
    await page.keyboard.press("Escape");
    await options.click();
    await page.getByRole("menuitem", { name: "Pin" }).click();
    const pins = async () =>
      (await (await fetch(new URL("/api/pins", app.server.url))).json()) as { id: string }[];
    await eventually(async () => expect((await pins()).map((n) => n.id)).toContain(note.id));
  }, 15_000);

  test("arrow keys pressed as the menu opens reach the board's Move to submenu", async () => {
    const note = await app.api.create({
      title: "Keys race",
      body: "x",
      tags: ["keysrace", "status:todo"],
    });
    const page = await app.open(1280, "/?q=%23keysrace&layout=board");
    const todo = page.getByRole("region", { name: "todo" });
    await todo.getByRole("button", { name: "Keys race", exact: true }).waitFor();
    await todo.getByRole("button", { name: 'Options for "Keys race"' }).focus();
    // Pin, Share…, Move to: Enter opens on the first item, two arrows down reach Move to.
    await page.keyboard.press("Enter");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowRight");
    // Todo is checked and focused first; one arrow down is Doing.
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await eventually(async () =>
      expect((await app.api.get(note.id)).tags).toEqual(["keysrace", "status:doing"]),
    );
  }, 15_000);

  test("on a phone, the editor's menu reopened while it closes still runs the item chosen", async () => {
    const note = await app.api.create({ title: "Phone reopen", body: "x" });
    const page = await app.open(320, `/?note=${note.id}`);
    const more = page.getByRole("button", { name: "More actions" });
    await more.click();
    await page.getByRole("menuitem", { name: "Pin" }).waitFor();
    await page.keyboard.press("Escape");
    await more.click();
    await page.getByRole("menuitem", { name: "Pin" }).click();
    await more.click();
    await page.getByRole("menuitem", { name: "Unpin" }).waitFor();
  }, 15_000);
});
