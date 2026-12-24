import { afterEach, describe, expect, test } from "bun:test";

import { chosenTimeZone, storedZone, timeZone, zoneChoices } from "@/app/ui/helpers/time-zone";
import { matching } from "@/modules/notes/ui/helpers/listing";
import { deviceTimeZone } from "@/modules/properties/domain/properties";

const before = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
const holding = (value: string | null) =>
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: { getItem: () => value, setItem: () => {} },
  });

afterEach(() => {
  chosenTimeZone.set("");
  if (before) Object.defineProperty(globalThis, "localStorage", before);
  else Reflect.deleteProperty(globalThis, "localStorage");
});

describe("the time zone a device reads today in", () => {
  test("a stored zone nothing knows is ignored", () => {
    holding("Mars/Olympus");
    expect(storedZone()).toBe("");
    holding("Asia/Tokyo");
    expect(storedZone()).toBe("Asia/Tokyo");
    holding(null);
    expect(storedZone()).toBe("");
  });

  test("no choice is the device's own", () => {
    expect(timeZone()).toBe(deviceTimeZone());
    chosenTimeZone.set("Asia/Tokyo");
    expect(timeZone()).toBe("Asia/Tokyo");
  });
});

describe("the zones to choose from", () => {
  const ids = (chosen: string, listed: string[]) => zoneChoices(chosen, listed).map((z) => z.id);
  const found = (text: string, listed: string[]) =>
    matching(zoneChoices("", listed), text, (z) => z.find).map((z) => z.id);

  test("have UTC, listed by the engine or not", () => {
    expect(ids("", ["Asia/Tokyo"])).toEqual(["UTC", "Asia/Tokyo"]);
    expect(ids("", ["UTC"])).toEqual(["UTC"]);
  });

  test("have the chosen one, so it is never shown as Automatic", () => {
    expect(ids("Asia/Kolkata", ["Asia/Calcutta"])).toContain("Asia/Kolkata");
  });

  test("are found by their name, by words and by a city's current name", () => {
    const listed = ["America/New_York", "Europe/Kiev"];
    for (const text of ["new_york", "new york"])
      expect(found(text, listed)).toEqual(["America/New_York"]);
    for (const text of ["kiev", "kyiv"]) expect(found(text, listed)).toEqual(["Europe/Kiev"]);
  });
});
