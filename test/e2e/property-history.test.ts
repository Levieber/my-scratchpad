// `pad-history` in a real browser: a note's table of how a property changed, another note's by its
// title, the editor's error for a title two notes have, phones, and the shared page.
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

const block = (...lines: string[]) =>
  ["```pad-history", 'property = "rent"', ...lines, "```"].join("\n");

describeE2E("pad-history", () => {
  const app = useApp();

  /** A lease whose rent the person set and an agent raised, and the page reading it. */
  async function lease(title: string) {
    // The file's tests share one server, and a title two notes have names neither.
    const flat = await app.api.create({ title, tags: ["rent:brl2100"] }, "human");
    await app.api.update(flat.id, { tags: ["rent:brl2250"] }, "claude-code");
    const hub = await app.api.create({
      title: `${title} finances`,
      body: [
        `# ${title} finances`,
        "",
        block(`from = "${title.toLowerCase()}"`, 'label = "Rent"'),
      ].join("\n"),
    });
    return { flat, hub };
  }

  test("each value with its date, change and author, updated as the note changes", async () => {
    const { flat } = await lease("Lease");
    const page = await app.open(1280);
    await openNote(page, "Lease finances");

    const card = page.getByRole("region", { name: "Property history: Rent" });
    const rows = card.locator("tbody tr");
    await eventually(async () => expect(await rows.count()).toBe(2));
    const text = await rows.first().textContent();
    for (const part of ["2,250.00", "+R$150.00", "claude-code"]) expect(text).toContain(part);
    expect(await rows.nth(1).textContent()).toContain("2,100.00");
    expect(await violations(page)).toEqual([]);

    await app.api.update(flat.id, { tags: ["rent:brl2400"] }, "landlord");
    await poll(page);
    await eventually(async () => expect(await rows.count()).toBe(3));
  }, 30_000);

  test("says a refused read in the card alone, not in a toast too", async () => {
    await lease("Refused lease");
    const page = await app.open(1280);
    await page.route(/\/properties\/rent\/history/, (route) =>
      route.fulfill({ status: 400, json: { error: "invalidParam", message: "no such day" } }),
    );
    await openNote(page, "Refused lease finances");
    const card = page.getByRole("region", { name: "Property history: Rent" });
    await card.getByText("Couldn't read the history: no such day").waitFor();
    expect(await page.locator("[data-sonner-toast]").count()).toBe(0);
  });

  test("reads this note's by default, fits a phone, and says when a title names two notes", async () => {
    await app.api.create({ title: "Twin", body: "a" });
    await app.api.create({ title: "Twin", body: "b" });
    await app.api
      .create({
        title: "Phone lease",
        body: ["# Phone lease", "", block(), "", block('from = "Twin"', 'label = "Twins"')].join(
          "\n",
        ),
        tags: ["rent:brl123456.78"],
      })
      .then((note) =>
        // An author's name is as long as the client makes it, up to the API's limit.
        app.api.update(
          note.id,
          { tags: ["rent:brl123456.99"] },
          "an-agent-with-a-very-long-name-".repeat(2),
        ),
      );

    for (const width of [320, 390]) {
      const page = await app.open(width);
      await openNote(page, "Phone lease");
      const own = page.getByRole("region", { name: "Property history: Rent" });
      await eventually(async () => expect(await own.textContent()).toContain("123,456.99"));
      const twins = page.getByRole("region", { name: "Property history: Twins" });
      await twins.getByRole("alert").getByText("use its id", { exact: false }).waitFor();
      const edge = await own.boundingBox();
      for (const badge of await own.locator('[data-slot="pad-meta-badge"]').all()) {
        const box = await badge.boundingBox();
        expect(box!.x + box!.width).toBeLessThanOrEqual(edge!.x + edge!.width);
      }
      expect(await violations(page)).toEqual([]);
    }
  }, 30_000);

  test("a title that reads as a search still names its note", async () => {
    await app.api.create({ title: "Flat #12 in:town", tags: ["rent:brl900"] });
    await app.api.create({ title: "Flat dashboard", body: block('from = "Flat #12 in:town"') });

    const page = await app.open(1280);
    await openNote(page, "Flat dashboard");
    const card = page.getByRole("region", { name: "Property history: Rent" });
    await eventually(async () => expect(await card.textContent()).toContain("900.00"));
  }, 30_000);

  test("a shared page shows a shared note's values without authors", async () => {
    const { flat, hub } = await lease("Cabin");
    await app.api.share(flat.id);
    const { share } = (await app.api.share(hub.id)) as { share: { path: string } };

    const page = await app.open(1280);
    await page.goto(new URL(share.path, app.server.url).href);
    const card = page.getByRole("region", { name: "Property history: Rent" });
    await eventually(async () => expect(await card.locator("tbody tr").count()).toBe(2));
    expect(await card.textContent()).toContain("2,250.00");
    expect(await page.getByText("claude-code").count()).toBe(0);
    expect(await violations(page)).toEqual([]);
  }, 30_000);
});
