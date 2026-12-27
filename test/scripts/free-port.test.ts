import { describe, expect, test } from "bun:test";

import { pickFreePort } from "@scripts/free-port";

/** Linux gives ports from here on; macOS and Windows, from 49152. */
const FIRST_GIVEN = 32_768;

describe("pickFreePort", () => {
  test("returns a valid loopback port that can be bound immediately", async () => {
    const port = await pickFreePort();
    expect(Number.isInteger(port)).toBe(true);
    expect(port).toBeGreaterThanOrEqual(1);
    expect(port).toBeLessThanOrEqual(65535);

    const server = Bun.serve({ hostname: "127.0.0.1", port, fetch: () => new Response("ok") });
    try {
      expect(server.port).toBe(port);
    } finally {
      await server.stop(true);
    }
  });

  // Whoever picks one binds it later, in another process.
  test("the port isn't one the system gives to another program before it is used", async () => {
    const picked = await Promise.all(Array.from({ length: 50 }, () => pickFreePort()));
    expect(Math.max(...picked)).toBeLessThan(FIRST_GIVEN);
  });
});
