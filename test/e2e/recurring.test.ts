// A recurring template's schedule line in its note: when the next note is made, Create now and
// Skip next, and nothing on a note that isn't one.
import { expect } from "bun:test";

import {
  describeE2E,
  eventually,
  openNote,
  poll,
  test,
  useApp,
  violations,
} from "@test/e2e/support";

describeE2E("recurring notes", () => {
  const app = useApp();

  test("a recurring template shows its schedule; Skip next and Create now act on it", async () => {
    const tpl = await app.api.create({
      title: "Rent {{date}}",
      body: "Pay",
      tags: ["kind:template", "every:monthly", "next:2999-04-01"],
    });
    await app.api.create({ title: "Plain note", body: "x" });
    const page = await app.open(1280, "/notes");
    await openNote(page, "Plain note");
    expect(await page.getByRole("region", { name: "Recurring schedule" }).count()).toBe(0);

    await openNote(page, "Rent {{date}}");
    const line = page.getByRole("region", { name: "Recurring schedule" });
    await line.getByText(/Repeats monthly, next note .*Apr.* 2999/).waitFor();

    await line.getByRole("button", { name: "Skip next" }).click();
    await eventually(async () =>
      expect((await app.api.get(tpl.id)).tags).toContain("next:2999-05-01"),
    );
    await line.getByText(/May.* 2999/).waitFor();

    await line.getByRole("button", { name: "Create now" }).click();
    await page.getByText(/Made "Rent 2999-05-01"/).waitFor();
    await eventually(async () =>
      expect((await app.api.get(tpl.id)).tags).toContain("next:2999-06-01"),
    );
  });

  test("one click on Create now makes one note, and the next date moves one cycle", async () => {
    const tpl = await app.api.create({
      title: "Gym {{date}}",
      body: "x",
      tags: ["kind:template", "every:monthly", "next:2999-12-31"],
    });
    const page = await app.open(1280, "/notes");
    await openNote(page, "Gym {{date}}");
    await page.getByRole("button", { name: "Create now" }).click();
    await page.getByText(/Made "Gym 2999-12-31"/).waitFor();
    await eventually(async () =>
      expect((await app.api.get(tpl.id)).tags).toContain("next:3000-01-31"),
    );
    // Give a second, unwanted request time to land before counting.
    await page.waitForTimeout(1_500);
    const made = await app.call<{ title: string }[]>("GET", "/api/notes?q=Gym");
    expect(made.filter((n) => n.title.startsWith("Gym 2999")).map((n) => n.title)).toEqual([
      "Gym 2999-12-31",
    ]);
  });

  test("a schedule that has run past its until: says it has ended", async () => {
    await app.api.create({
      title: "Old sub",
      body: "x",
      tags: ["kind:template", "every:monthly", "until:2020-06-01"],
    });
    const page = await app.open(1280, "/notes");
    await openNote(page, "Old sub");
    const line = page.getByRole("region", { name: "Recurring schedule" });
    await line.getByText(/Repeated monthly until .*2020: this schedule has ended/).waitFor();
    expect(await line.getByRole("button").count()).toBe(0);
  });

  test("a schedule that can't be read says why, and offers no action until it is fixed", async () => {
    const tpl = await app.api.create({
      title: "Rent {{date}}",
      body: "Pay",
      tags: ["kind:template", "every:montly", "next:2999-04-01", "into:nowhere"],
    });
    const page = await app.open(320, "/notes");
    await openNote(page, "Rent {{date}}");
    const line = page.getByRole("region", { name: "Recurring schedule" });
    await line.getByText("Makes no notes").waitFor();
    await line.getByText('Did you mean "monthly"?').waitFor();
    await line.getByText('"into:nowhere" names no live page').waitFor();
    expect(await line.getByRole("button", { name: "Create now" }).isDisabled()).toBe(true);
    expect(await line.getByRole("button", { name: "Skip next" }).isDisabled()).toBe(true);
    expect(await violations(page)).toEqual([]);
    await app.api.update(tpl.id, { tags: ["kind:template", "every:monthly", "next:2999-04-01"] });
    await poll(page);
    await line.getByText(/Repeats monthly, next note/).waitFor();
  }, 30_000);

  test("on a phone the line wraps and the page doesn't scroll sideways", async () => {
    await app.api.create({
      title: "Rent {{date}}",
      body: "Pay",
      tags: ["kind:template", "every:3m", "next:2999-04-01"],
    });
    const page = await app.open(320, "/notes");
    await openNote(page, "Rent {{date}}");
    await page.getByRole("button", { name: "Create now" }).waitFor();
    expect(await violations(page)).toEqual([]);
  });
});
