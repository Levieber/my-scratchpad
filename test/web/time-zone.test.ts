import { afterEach, describe, expect, test } from "bun:test";

import { deviceTimeZone } from "@/shared/properties";
import { chosenTimeZone, storedZone, timeZone } from "@/web/lib/time-zone";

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
