import { expect, test } from "bun:test";

import { noteOnlyNames } from "@/web/lib/computing";

const properties = new Set(["amount", "due"]);

test("names no property or formula gives are the ones only a note's input can", () => {
  expect(noteOnlyNames(["days_left = days(today(), due)"], properties)).toEqual([]);
  expect(
    noteOnlyNames(
      [
        'amount_brl = if(currency(amount) == "usd", money("brl", number(amount) * usd_brl), amount)',
        "taxed = amount_brl * (1 + vat)",
      ],
      properties,
    ),
  ).toEqual(["usd_brl", "vat"]);
});

test("a text in quotes, a function and a match: label are not names", () => {
  expect(
    noteOnlyNames(['share = total("#budget", sum(limit), match: "usd_brl")'], new Set(["limit"])),
  ).toEqual([]);
});
