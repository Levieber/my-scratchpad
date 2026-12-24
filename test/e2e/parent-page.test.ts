// The page a note is under, on its row or card in every layout and place: it opens that page,
// is read once per page however many rows name it, and a visitor isn't told it.
import { expect } from "bun:test";

import { describeE2E, eventually, test, useApp, violations } from "@test/e2e/support";
import type { Page } from "playwright-core";

import { LAYOUTS } from "@/modules/views/domain/layouts";
import type { ShareResult } from "@/shared/domain/domain";
import { en } from "@/shared/i18n";

const block = (lines: string) => "```pad-view\n" + lines + "\n```";

const notes = (page: Page) => page.getByRole("navigation", { name: "Notes" });

const pick = (page: Page, label: string) =>
  page.getByRole("radiogroup", { name: "Layout" }).getByRole("radio", { name: label }).click();

describeE2E("the page a note is under", () => {
  const app = useApp();

  test("every layout names it, a click opens it, and a note at the top names none", async () => {
    const house = await app.api.create({ title: "House projects", body: "rooms" });
    await app.api.create({
      title: "Paint the hallway",
      body: "Two coats",
      tags: ["parent-e2e", "status:later"],
      parent_id: house.id,
    });
    await app.api.create({ title: "Ideas for the weekend", body: "Hike", tags: ["parent-e2e"] });
    const page = await app.open(1280);
    await page.getByRole("combobox", { name: "Search" }).fill("#parent-e2e");
    for (const { key } of LAYOUTS.filter((l) => l.key !== "pages")) {
      const label = en.web.views.layouts[key];
      await pick(page, label);
      await page.locator(`nav[aria-label=Notes][data-layout=${key}]`).waitFor();
      const under = notes(page).getByRole("button", { name: /^Under / });
      await under.first().waitFor();
      expect([key, await under.allTextContents()]).toEqual([key, ["Under House projects"]]);
      expect([key, await violations(page)]).toEqual([key, []]);
    }
    await pick(page, "List");
    await notes(page).getByRole("button", { name: "Under House projects" }).click();
    await eventually(async () =>
      expect(await page.getByPlaceholder("Title").inputValue()).toBe("House projects"),
    );
  }, 30_000);

  test("on a phone it opens the page from the list, without making the meta line taller", async () => {
    const house = await app.api.create({ title: "Garage", body: "tools" });
    await app.api.create({
      title: "Fix the gate",
      body: "x",
      tags: ["phone-e2e"],
      parent_id: house.id,
    });
    const page = await app.open(390);
    await page.getByRole("combobox", { name: "Search" }).fill("#phone-e2e");
    const under = notes(page).getByRole("button", { name: "Under Garage" });
    await under.waitFor();
    const line = under.locator("xpath=..");
    const lineHeight = parseFloat(await line.evaluate((el) => getComputedStyle(el).lineHeight));
    expect((await line.boundingBox())!.height).toBeLessThan(lineHeight * 1.6);
    expect(await violations(page)).toEqual([]);
    await under.click();
    await eventually(async () =>
      expect(await page.getByPlaceholder("Title").inputValue()).toBe("Garage"),
    );
  }, 20_000);

  test("is read once for all the rows under it, not once per row", async () => {
    const garden = await app.api.create({ title: "Garden", body: "beds", tags: ["elsewhere"] });
    for (const name of ["Tomatoes", "Basil", "Mint"])
      await app.api.create({ title: name, body: "x", tags: ["once-e2e"], parent_id: garden.id });
    const page = await (await app.context(1280)).newPage();
    const reads: string[] = [];
    page.on("request", (r) => {
      if (new URL(r.url()).pathname === `/api/notes/${garden.id}`) reads.push(r.url());
    });
    await page.goto("/?q=%23once-e2e");
    await eventually(async () =>
      expect(await notes(page).getByRole("button", { name: "Under Garden" }).count()).toBe(3),
    );
    // None when a list this device read holds it already, else one.
    expect(reads.length).toBeLessThanOrEqual(1);
  }, 20_000);

  test("an embedded view doesn't name the note it is in, but does name another page", async () => {
    const trip = await app.api.create({ title: "Trip", body: `plan\n\n${block("query: #trip")}` });
    const other = await app.api.create({ title: "Errands", body: "x" });
    await app.api.create({
      title: "Book the train",
      body: "x",
      tags: ["trip"],
      parent_id: trip.id,
    });
    await app.api.create({ title: "Buy a map", body: "x", tags: ["trip"], parent_id: other.id });
    const page = await app.open(1280, `/?note=${trip.id}`);
    const embedded = page.getByRole("region", { name: "Embedded view: #trip" });
    await embedded.getByRole("button", { name: "Book the train", exact: true }).waitFor();
    await embedded.getByRole("button", { name: "Under Errands" }).waitFor();
    expect(await embedded.getByRole("button", { name: "Under Trip" }).count()).toBe(0);
  }, 20_000);

  test("a visitor isn't told the page a shared note is under, even a shared one", async () => {
    const share = async (id: string) =>
      (
        (await (
          await fetch(new URL(`/api/notes/${id}/share`, app.server.url), {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: "{}",
          })
        ).json()) as ShareResult
      ).share;
    const lisbon = await app.api.create({ title: "Lisbon", body: "# Lisbon\nHills." });
    const tram = await app.api.create({
      title: "Tram 28",
      body: "# Tram 28",
      tags: ["trip"],
      parent_id: lisbon.id,
    });
    const host = await app.api.create({
      title: "Trip",
      body: `# Trip\n\n${block("query: #trip")}`,
    });
    for (const n of [lisbon, tram]) await share(n.id);
    const s = await share(host.id);

    const visitor = await (await app.context(390)).newPage();
    await visitor.goto(s.path);
    const shown = visitor.getByRole("region", { name: "Embedded view" });
    await shown.getByRole("link", { name: "Tram 28" }).waitFor();
    expect(await shown.getByText("Lisbon").count()).toBe(0);
  }, 25_000);
});
