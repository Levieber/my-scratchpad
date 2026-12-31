// Note components from the shared registry in a real browser: pad-row, pad-stat, pad-view v2,
// legacy pad-view v1, editor parse errors (including unquoted #), unknown/newer code fallback,
// phone stacking, and shared-page filtering.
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

import type { ShareResult } from "@/shared/domain/domain";

describeE2E("note components", () => {
  const app = useApp();

  test("renders pad-row side by side on desktop, updates pad-stat live, shows parse errors to editors and keeps unknown/newer blocks as code", async () => {
    await app.api.create({ title: "Fix onboarding", body: "a", tags: ["launch", "status:todo"] });
    await app.api.create({ title: "Pricing page", body: "b", tags: ["launch", "status:todo"] });
    await app.api.create({ title: "Write blog post", body: "c", tags: ["launch", "status:doing"] });
    await app.api.create({ title: "Shipped item", body: "d", tags: ["launch", "status:done"] });

    await app.api.create({
      title: "Launch hub",
      body: [
        "# Launch hub",
        "",
        "```pad-row",
        "[[items]]",
        'type = "pad-stat"',
        'label = "Open tasks"',
        'query = "#launch #status:todo"',
        "",
        "[[items]]",
        'type = "pad-stat"',
        'label = "In progress"',
        'query = "#launch #status:doing"',
        "",
        "[[items]]",
        'type = "pad-stat"',
        'label = "Shipped"',
        'query = "#launch #status:done"',
        "```",
        "",
        "```pad-view",
        'query = "#launch #status:doing"',
        'layout = "list"',
        "```",
        "",
        "```pad-view",
        "query: #launch #status:done",
        "layout: list",
        "```",
        "",
        "```pad-stat",
        'label = "Broken"',
        "query = #launch",
        "```",
        "",
        "```pad-future",
        'title = "Unknown component"',
        "```",
        "",
        "```pad-view v9",
        'query = "#launch"',
        "```",
      ].join("\n"),
    });

    const page = await app.open(1280);
    await openNote(page, "Launch hub");

    const row = page.locator('[data-slot="pad-row"]');
    const stats = row.locator('[data-slot="pad-stat"]');
    await eventually(async () => expect(await stats.count()).toBe(3));
    await eventually(async () => {
      expect(await stats.nth(0).textContent()).toContain("2");
      expect(await stats.nth(1).textContent()).toContain("1");
      expect(await stats.nth(2).textContent()).toContain("1");
    });

    // Side by side on desktop: same top row, strictly increasing left edge.
    const boxes = await Promise.all([0, 1, 2].map((i) => stats.nth(i).boundingBox()));
    expect(boxes.every(Boolean)).toBe(true);
    expect(Math.abs(boxes[0]!.y - boxes[1]!.y)).toBeLessThan(4);
    expect(Math.abs(boxes[1]!.y - boxes[2]!.y)).toBeLessThan(4);
    expect(boxes[0]!.x).toBeLessThan(boxes[1]!.x);
    expect(boxes[1]!.x).toBeLessThan(boxes[2]!.x);

    // Both pad-view v2 and legacy pad-view v1 show their live notes.
    await page
      .getByRole("region", { name: "Embedded view: #launch #status:doing" })
      .getByRole("button", { name: "Write blog post", exact: true })
      .waitFor();
    await page
      .getByRole("region", { name: "Embedded view: #launch #status:done" })
      .getByRole("button", { name: "Shipped item", exact: true })
      .waitFor();

    // Parse error callout explains why to the editor, including quoting #.
    const err = page.locator('[data-slot="pad-component-error"]');
    await err.waitFor();
    const errText = await err.textContent();
    expect(errText).toContain("pad-stat");
    expect(errText).toContain("Line 2");
    expect(errText).toContain("#");

    // Unknown component and newer version render as plain code blocks.
    await page.locator("pre code", { hasText: 'title = "Unknown component"' }).waitFor();
    await page.locator("pre code", { hasText: 'query = "#launch"' }).waitFor();

    expect(await violations(page)).toEqual([]);

    // Live update: an agent adds a matching note and the stat count updates on poll.
    await app.api.create({ title: "Extra todo", body: "e", tags: ["launch", "status:todo"] });
    await poll(page);
    await eventually(async () => expect(await stats.nth(0).textContent()).toContain("3"));

    // Clicking a pad-stat card opens its query in Search.
    await stats.nth(0).click();
    expect(await page.getByRole("combobox", { name: "Search" }).inputValue()).toBe(
      "#launch #status:todo",
    );
  }, 30_000);

  test("a slip in a block's name or a field is told in Write, though the block still shows", async () => {
    await app.api.create({
      title: "Slips",
      body: [
        "```pad-totla",
        'query = "#a"',
        "```",
        "",
        "```pad-stat",
        'label = "Shown"',
        'query = "#a"',
        "colour = 3",
        "```",
        "",
        "```pad-view",
        "limit = 0",
        'layout = "bord"',
        "```",
      ].join("\n"),
    });
    const page = await app.open(1280);
    await openNote(page, "Slips");
    await page.locator("[data-slot=pad-stat]").getByText("Shown").waitFor();
    // One block, all that is wrong with it.
    const callout = page.locator("[data-slot=pad-component-error]");
    expect(await callout.getByRole("listitem").count()).toBe(2);
    await page.getByRole("tab", { name: "Write" }).click();
    await page.getByRole("button", { name: "5 component errors" }).waitFor();
    const told = page.locator("[data-slot=pad-component-error]");
    expect(await told.nth(0).textContent()).toContain('Did you mean "pad-total"?');
    expect(await told.nth(1).textContent()).toContain('pad-stat has no field "colour"');
    expect(await told.nth(4).textContent()).toContain('Did you mean "board"?');
    await told.nth(1).getByRole("button", { name: "Go to line 8" }).click();
    expect(
      await page
        .getByRole("textbox", { name: "Body" })
        .evaluate((el: HTMLTextAreaElement) => el.value.slice(el.selectionStart, el.selectionEnd)),
    ).toBe("colour = 3");
    expect(await violations(page)).toEqual([]);
  }, 30_000);

  test("shows multiple component parse errors in Write mode across sizes, collapses, jumps to lines and clears when fixed", async () => {
    await app.api.create({
      title: "Broken in write",
      body: [
        "# Hub",
        "",
        "```pad-stat",
        'label = "Blocked"',
        "query = #launch",
        "```",
        "",
        "```pad-view v2",
        'layout = "list"',
        "```",
      ].join("\n"),
    });
    for (const width of [320, 390, 1280, 2560]) {
      const page = await app.open(width);
      await openNote(page, "Broken in write");
      await page.getByRole("tab", { name: "Write" }).click();

      const toggle = page.getByRole("button", { name: "2 component errors" });
      await toggle.waitFor();
      const errs = page.locator('[data-slot="pad-component-error"]');
      expect(await errs.count()).toBe(2);
      expect(await errs.nth(0).textContent()).toContain("query = #launch");
      expect(await errs.nth(1).textContent()).toContain('Needs "query" or "view"');
      // A target a finger can hit, in the tray's own colors.
      const jump = await errs.nth(0).getByRole("button", { name: "Go to line 5" }).boundingBox();
      expect(jump!.height).toBeGreaterThanOrEqual(24);
      expect(await violations(page)).toEqual([]);

      // Collapsing keeps the count visible and hides the list; expanding brings it back.
      await toggle.click();
      expect(await errs.count()).toBe(0);
      await toggle.click();
      expect(await errs.count()).toBe(2);

      // Mutate only on the last viewport so earlier checks always see the broken note.
      if (width === 2560) {
        await errs.nth(0).getByRole("button", { name: "Go to line 5" }).click();
        const body = page.getByRole("textbox", { name: /body/i });
        const selected = await body.evaluate((el: HTMLTextAreaElement) =>
          el.value.slice(el.selectionStart, el.selectionEnd),
        );
        expect(selected).toBe("query = #launch");

        // Fixing both blocks in Write mode removes the error tray immediately.
        await body.fill(
          [
            "# Hub",
            "",
            "```pad-stat",
            'label = "Blocked"',
            'query = "#launch"',
            "```",
            "",
            "```pad-view v2",
            'query = "#launch"',
            'layout = "list"',
            "```",
          ].join("\n"),
        );
        await eventually(async () =>
          expect(await page.locator('[data-slot="pad-component-errors"]').count()).toBe(0),
        );
      }
    }
  }, 30_000);

  test("stacks pad-row vertically on phones without overflow", async () => {
    await app.api.create({ title: "Phone item", body: "x", tags: ["mobile", "status:todo"] });
    await app.api.create({
      title: "Phone hub",
      body: [
        "# Phone hub",
        "",
        "```pad-row",
        "[[items]]",
        'type = "pad-stat"',
        'label = "First"',
        'query = "#mobile #status:todo"',
        "",
        "[[items]]",
        'type = "pad-stat"',
        'label = "Second"',
        'query = "#mobile #status:done"',
        "```",
      ].join("\n"),
    });

    for (const width of [320, 390]) {
      const page = await app.open(width);
      await openNote(page, "Phone hub");
      const stats = page.locator('[data-slot="pad-row"] [data-slot="pad-stat"]');
      await eventually(async () => expect(await stats.nth(0).textContent()).toContain("1"));
      const first = await stats.nth(0).boundingBox();
      const second = await stats.nth(1).boundingBox();
      expect(first && second).toBeTruthy();
      expect(Math.abs(first!.x - second!.x)).toBeLessThan(4);
      expect(second!.y).toBeGreaterThan(first!.y + first!.height - 2);
      expect(await violations(page)).toEqual([]);
    }
  }, 30_000);

  test("a shared page shows only shared notes through components and hides editor parse errors", async () => {
    const pub = await app.api.create({
      title: "Public launch task",
      body: "ok",
      tags: ["pubcomp"],
    });
    await app.api.create({ title: "Private launch task", body: "secret", tags: ["pubcomp"] });
    const hub = await app.api.create({
      title: "Public hub",
      body: [
        "# Public hub",
        "",
        "```pad-row",
        "[[items]]",
        'type = "pad-stat"',
        'label = "Public count"',
        'query = "#pubcomp"',
        "",
        "[[items]]",
        'type = "pad-view"',
        'query = "#pubcomp"',
        'layout = "list"',
        "```",
        "",
        "```pad-stat",
        'label = "Broken"',
        "query = #pubcomp",
        "```",
      ].join("\n"),
    });

    const shareNote = async (id: string) =>
      (await (
        await fetch(new URL(`/api/notes/${id}/share`, app.server.url), { method: "POST" })
      ).json()) as ShareResult;
    await shareNote(pub.id);
    const { share } = await shareNote(hub.id);

    const page = await app.open(1280);
    await page.goto(new URL(share.path, app.server.url).href);

    const stat = page.locator('[data-slot="pad-stat"]');
    await stat.waitFor();
    expect(await stat.textContent()).toContain("Public count");
    expect(await stat.textContent()).toContain("1");
    // Only the shared note appears in the nested pad-view; never the private one.
    await page.getByRole("link", { name: "Public launch task" }).waitFor();
    expect(await page.getByText("Private launch task").count()).toBe(0);
    // Visitors cannot edit, and a broken block's text is the owner's: it shows as nothing.
    expect(await page.locator('[data-slot="pad-component-error"]').count()).toBe(0);
    expect(await page.getByText("query = #pubcomp").count()).toBe(0);
    expect(await violations(page)).toEqual([]);
  }, 30_000);

  test("a pad-form adds each answer as a note under the form's page and says so with a link", async () => {
    await app.api.create({
      title: "Budget",
      body: [
        "```pad-form",
        'tags = ["transaction"]',
        'title = "what"',
        'button = "Add transaction"',
        "",
        "[[field]]",
        'name = "what"',
        'label = "What"',
        'type = "text"',
        "required = true",
        "",
        "[[field]]",
        'name = "amount"',
        'label = "Amount"',
        'type = "money"',
        'currency = "brl"',
        "required = true",
        "```",
      ].join("\n"),
    });
    const page = await app.open(1280);
    await openNote(page, "Budget");

    const form = page.locator('[data-slot="pad-form"]');
    await form.waitFor();
    await form.getByRole("button", { name: "Add transaction" }).click();
    await eventually(async () =>
      expect(await form.locator('[data-slot="pad-field-error"]').count()).toBe(2),
    );

    await form.getByLabel("What").fill("Lunch");
    await form.getByLabel("Amount", { exact: true }).fill("12.50");
    await form.getByRole("button", { name: "Add transaction" }).click();
    await form.getByRole("status").waitFor();
    expect(await form.getByLabel("What").inputValue()).toBe("");

    await eventually(async () => {
      const found = await app.call("GET", "/api/notes?q=Lunch");
      const made = (found as { title: string; tags: string[] }[]).find((n) => n.title === "Lunch");
      expect(made?.tags).toEqual(["transaction", "amount:brl12.50"]);
    });

    await form.getByLabel("What").fill("Refund");
    const amount = form.getByLabel("Amount", { exact: true });
    const sign = form.getByRole("button", { name: "Amount negative" });
    // Keeps the decimal keypad on mobile; the sign toggle lets iPhone users enter a minus.
    expect(await amount.getAttribute("inputmode")).toBe("decimal");
    expect(await sign.getAttribute("aria-pressed")).toBe("false");
    await sign.click();
    expect(await sign.getAttribute("aria-pressed")).toBe("true");
    expect(await amount.inputValue()).toBe("-");
    await amount.focus();
    await amount.pressSequentially("7,25");
    expect(await amount.inputValue()).toBe("-7.25");
    await form.getByRole("button", { name: "Add transaction" }).click();
    await eventually(async () => {
      const found = await app.call("GET", "/api/notes?q=Refund");
      const made = (found as { title: string; tags: string[] }[]).find((n) => n.title === "Refund");
      expect(made?.tags).toEqual(["transaction", "amount:brl-7.25"]);
    });

    // Typing or pasting a currency-prefixed amount switches currency instead of doubling it.
    await form.getByLabel("What").fill("Domain");
    await amount.fill("usd15");
    expect(await amount.inputValue()).toBe("15");
    await form.getByRole("button", { name: "Add transaction" }).click();
    await eventually(async () => {
      const found = await app.call("GET", "/api/notes?q=Domain");
      const made = (found as { title: string; tags: string[] }[]).find((n) => n.title === "Domain");
      expect(made?.tags).toEqual(["transaction", "amount:usd15"]);
    });

    // The server's totals read the saved signs back as positive and negative (+12.50 - 7.25 = 5.25).
    const summed = (await app.call(
      "GET",
      `/api/totals?${new URLSearchParams({ q: "#transaction", total: "Net = sum(amount)" })}`,
    )) as { totals: { name: string; value: unknown }[] };
    expect(summed.totals).toEqual([
      {
        name: "Net",
        value: {
          type: "money",
          amounts: [
            { currency: "brl", amount: "5.25" },
            { currency: "usd", amount: "15.00" },
          ],
        },
      },
    ]);
    expect(await violations(page)).toEqual([]);
  }, 30_000);

  test("a pad-form money field shows a plain default with its sign", async () => {
    await app.api.create({
      title: "Rent form",
      body: [
        "```pad-form",
        'tags = ["bill"]',
        'title = "what"',
        'button = "Add bill"',
        "",
        "[[field]]",
        'name = "what"',
        'label = "What"',
        'type = "text"',
        "required = true",
        "",
        "[[field]]",
        'name = "amount"',
        'label = "Amount"',
        'type = "money"',
        'currency = "brl"',
        'default = "-50"',
        "required = true",
        "```",
      ].join("\n"),
    });
    const page = await app.open(1280);
    await openNote(page, "Rent form");

    const form = page.locator('[data-slot="pad-form"]');
    await form.waitFor();
    expect(await form.getByLabel("Amount", { exact: true }).inputValue()).toBe("-50");
    expect(
      await form.getByRole("button", { name: "Amount negative" }).getAttribute("aria-pressed"),
    ).toBe("true");
    await form.getByLabel("What").fill("Internet");
    await form.getByRole("button", { name: "Add bill" }).click();
    await eventually(async () => {
      const found = await app.call("GET", "/api/notes?q=Internet");
      const made = (found as { title: string; tags: string[] }[]).find(
        (n) => n.title === "Internet",
      );
      expect(made?.tags).toEqual(["bill", "amount:brl-50"]);
    });

    // Another currency is for one answer: the next starts from the default, shown as it is saved.
    const currency = form.getByLabel("Amount currency");
    await form.getByLabel("What").fill("Hosting");
    await form.getByLabel("Amount", { exact: true }).fill("usd-9");
    await eventually(async () => expect(await currency.textContent()).toContain("USD"));
    await form.getByRole("button", { name: "Add bill" }).click();
    await eventually(async () => expect(await currency.textContent()).toContain("BRL"));
    expect(await form.getByLabel("Amount", { exact: true }).inputValue()).toBe("-50");
  }, 30_000);
});
