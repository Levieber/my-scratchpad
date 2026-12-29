// What `bun run screenshots:busy` fills the pages beside the notes with (test/e2e/busy-account.ts),
// read back through the API: a page seeded with little would look right in its picture whatever it does.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";

import { seedBusyAccount, seedBusyRows } from "@test/e2e/busy-account";
import {
  type Api,
  apiOn,
  ensureTestOwner,
  memoryBucket,
  type TestServer,
  testServer,
} from "@test/support";

describe("the busy account", () => {
  let server: TestServer;
  let api: Api;

  beforeAll(async () => {
    const { bucket } = memoryBucket();
    server = await testServer({ token: "busy-account", bucket });
    await ensureTestOwner(server);
    api = apiOn(server.url, "human", "busy-account");
    await seedBusyRows(api);
    await seedBusyAccount(api, { url: server.url, bucket });
  });
  afterAll(() => server.stop());

  for (const [path, atLeast, within] of [
    ["shares", 40],
    ["trash", 40, "notes"],
    ["files", 40, "files"],
    ["tokens", 40],
    ["oauth/redirects", 40, "user"],
    ["oauth/grants", 12],
    ["sessions", 12],
    ["invites", 40],
    ["users", 15],
    ["users/removed", 5],
    // Every 6 hours for a week, then daily, then monthly.
    ["backups", 80, "backups"],
  ] as const)
    test(`${path}: ${atLeast} or more`, async () => {
      const answer = await api("GET", `/api/${path}`);
      const listed: unknown[] = within ? answer[within] : answer;
      expect(listed.length).toBeGreaterThanOrEqual(atLeast);
    });
});
