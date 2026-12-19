// Renewing a browser sign-in: told apart from a sign-in the server has ended, a refresh that merely
// failed this time must not look like being signed out.
import { describe, expect, test } from "bun:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { renewSignIn } from "@/client/oauth-file";

const oauth = {
  client_id: "pad_c",
  access_token: "padat_a",
  refresh_token: "padrt_r",
  expires_at: 1,
};

const configAt = (url: string, signedIn: typeof oauth | undefined) => {
  const path = join(mkdtempSync(join(tmpdir(), "pad-renew-")), "config.json");
  writeFileSync(path, JSON.stringify({ url, ...(signedIn && { oauth: signedIn }) }));
  return path;
};

/** What renewing fails with, which must be an error. */
const failure = (path: string, url: string) =>
  renewSignIn(path, url, oauth.refresh_token).then(
    () => undefined,
    (error: unknown) => error,
  );

/** An address nothing answers at: a port that was just given back. */
const closedPort = async () => {
  const server = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: () => new Response("") });
  const url = `http://127.0.0.1:${server.port}`;
  await server.stop(true);
  return url;
};

describe("renewSignIn", () => {
  test("a server that can't be reached is an error, not a sign-in that ended", async () => {
    const url = await closedPort();
    const error = await failure(configAt(url, oauth), url);
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toContain("Cannot reach");
  });

  test("a server failing for a moment is an error too", async () => {
    const down = Bun.serve({
      port: 0,
      hostname: "127.0.0.1",
      fetch: () => new Response("", { status: 502 }),
    });
    try {
      const url = `http://127.0.0.1:${down.port}`;
      const error = await failure(configAt(url, oauth), url);
      expect((error as Error).message).toContain("502");
    } finally {
      await down.stop(true);
    }
  });

  test("a server that has no sign-in any more has ended it", async () => {
    const gone = Bun.serve({
      port: 0,
      hostname: "127.0.0.1",
      fetch: () => new Response("", { status: 404 }),
    });
    try {
      const url = `http://127.0.0.1:${gone.port}`;
      expect(await renewSignIn(configAt(url, oauth), url, oauth.refresh_token)).toBeUndefined();
    } finally {
      await gone.stop(true);
    }
  });

  test("a file with no sign-in left (logged out meanwhile) has none to renew", async () => {
    const path = configAt("http://127.0.0.1:9", undefined);
    expect(await renewSignIn(path, "http://127.0.0.1:9", oauth.refresh_token)).toBeUndefined();
  });

  test("tokens another process already renewed are used, not spent again", async () => {
    const renewed = { ...oauth, access_token: "padat_new", refresh_token: "padrt_new" };
    const path = configAt("http://127.0.0.1:9", renewed);
    expect(await renewSignIn(path, "http://127.0.0.1:9", oauth.refresh_token)).toEqual(renewed);
  });
});
