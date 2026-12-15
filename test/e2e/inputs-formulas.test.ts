// A view's inputs and per-note formulas in a real browser: the fields above the view, a formula as
// a column that follows an input, and an input edit kept by the saved view.
import { expect, test } from "bun:test";

import { describeE2E, eventually, useApp } from "@test/e2e/support";

import type { View } from "@/shared/domain";

describeE2E("inputs and formulas", () => {
  const app = useApp();
  const views = async () =>
    (await (await fetch(new URL("/api/views", app.server.url))).json()) as View[];

  test("a formula column follows an input, and editing it is kept by the view", async () => {
    await app.api.create({ title: "Lunch", body: "x", tags: ["tab", "amount:usd10"] });
    await app.api.create({ title: "Taxi", body: "x", tags: ["tab", "amount:brl20"] });
    await app.api.saveView({
      name: "Tab in BRL",
      query: "#tab",
      layout: "table",
      options: {
        properties: ["amount", "amount_brl"],
        inputs: ["usd_brl | USD → BRL | number | 5"],
        formulas: [
          'amount_brl = if(currency(amount) == "usd", money("brl", number(amount) * usd_brl), amount)',
        ],
        totals: ["Total in BRL = sum(amount_brl)"],
      },
    });
    const page = await app.open(1280, "/?q=%23tab&layout=table");
    const rate = page.getByRole("textbox", { name: "USD → BRL" });
    await eventually(async () => expect(await rate.inputValue()).toBe("5"));
    const row = (title: string) => page.getByRole("row").filter({ hasText: title });
    await eventually(async () => expect(await row("Lunch").textContent()).toContain("R$50.00"));

    await rate.fill("6");
    await rate.press("Enter");
    await eventually(async () => expect(await row("Lunch").textContent()).toContain("R$60.00"));
    await eventually(async () =>
      expect((await views()).find((v) => v.name === "Tab in BRL")?.options["inputs"]).toEqual([
        "usd_brl | USD → BRL | number | 6",
      ]),
    );
  }, 30_000);
});
