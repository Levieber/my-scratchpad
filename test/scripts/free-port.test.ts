import { describe, expect, test } from "bun:test";

import { pickFreePort } from "@scripts/free-port";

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
});
