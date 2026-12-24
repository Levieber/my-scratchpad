import { describe, expect, test } from "bun:test";

// The paths are built in a browser, which has an origin to key the cache by.
globalThis.location ??= { origin: "http://pad.test" } as Location;
const { listPath, totalsPath } = await import("@/app/ui/helpers/api-query");
const { keys } = await import("@/app/ui/helpers/queries");

const computing = { formula: [], input: [] };
const line = 'Peak = history("this", "rent", max(value))';

describe("a note's history read from the app", () => {
  test("sends the reader's zone for a search that names no day", () => {
    expect(totalsPath("#flat", null, [line], null)).toContain("tz=");
    expect(listPath({ q: "#flat", formula: ["a = history_first(rent)"] })).toContain("tz=");
    expect(totalsPath("#flat", null, ["count()"], null)).not.toContain("tz=");
  });

  test("is cached for the note it is read in", () => {
    const totals = (host: string) =>
      keys.totals("#flat", null, [line], null, null, { ...computing, this: host });
    expect(totals("a")).not.toEqual(totals("b"));
    const list = (host: string) =>
      keys.list("#flat", 10, null, undefined, undefined, false, {
        formula: [line],
        input: [],
        this: host,
      });
    expect(list("a")).not.toEqual(list("b"));
  });
});
