import { describe, expect, test } from "bun:test";

import { propertiesIn } from "@/modules/properties/domain/properties";

describe("propertiesIn", () => {
  test("lists each property in use with its types, the notes using it and its most used values", () => {
    const summary = propertiesIn([
      { tags: ["amount:brl-1", "due:2026-12-01", "urgent"] },
      { tags: ["amount:usd-2", "amount:brl-1", "category:food"] },
      { tags: ["urgent", "category:rent"] },
      { tags: ["category:food"] },
    ]);
    expect(summary).toEqual([
      {
        name: "category",
        types: ["text"],
        notes: 3,
        values: [
          { value: "food", count: 2 },
          { value: "rent", count: 1 },
        ],
      },
      {
        name: "amount",
        types: ["money"],
        notes: 2,
        values: [
          { value: "brl-1", count: 2 },
          { value: "usd-2", count: 1 },
        ],
      },
      { name: "due", types: ["date"], notes: 1, values: [{ value: "2026-12-01", count: 1 }] },
    ]);
  });

  test("a property with several types lists them in the order of readValue's ranking", () => {
    const [pages] = propertiesIn([{ tags: ["pages:n/a"] }, { tags: ["pages:320"] }]);
    expect(pages).toMatchObject({ name: "pages", types: ["number", "text"], notes: 2 });
  });

  test("a note counts once for a property however many of its values it has", () => {
    const [amount] = propertiesIn([{ tags: ["amount:brl-1", "amount:usd-2"] }]);
    expect(amount).toMatchObject({
      notes: 1,
      values: [
        { value: "brl-1", count: 1 },
        { value: "usd-2", count: 1 },
      ],
    });
  });

  test("shows at most ten values, the most used first", () => {
    const notes = Array.from({ length: 12 }, (_, i) => ({ tags: [`code:v${i}`] }));
    notes.push({ tags: ["code:v11"] });
    const [code] = propertiesIn(notes);
    expect(code!.values).toHaveLength(10);
    expect(code!.values[0]).toEqual({ value: "v11", count: 2 });
  });

  test("plain tags and empty values name no property", () => {
    expect(propertiesIn([{ tags: ["urgent", "log", "amount:"] }])).toEqual([]);
  });
});
