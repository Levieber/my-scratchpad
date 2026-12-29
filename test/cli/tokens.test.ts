// `pad token` as a person runs it: a token limited to a tag says so when it is made and listed.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { finished } from "@test/cli/support";
import { ROOT, spawnEnv, type TestServer, testServer } from "@test/support";

const TOKEN = "whole-account-token";
const dir = mkdtempSync(join(tmpdir(), "pad-tokens-"));
let server: TestServer;
beforeAll(async () => {
  server = await testServer({ token: TOKEN });
});
afterAll(async () => {
  await server.stop();
  rmSync(dir, { recursive: true, force: true });
});

const pad = (...args: string[]) =>
  finished(
    Bun.spawn([process.execPath, join(ROOT, "src/cli.ts"), "token", ...args], {
      cwd: dir,
      env: spawnEnv({
        PAD_URL: server.url.origin,
        PAD_TOKEN: TOKEN,
        HOME: dir,
        XDG_CONFIG_HOME: dir,
      }),
      stdout: "pipe",
      stderr: "pipe",
    }),
  );

test("--tag makes a token that says which notes it reads, and is refused with a scope to write", async () => {
  const create = (scope: string) =>
    pad("create", "--name", "Blog", "--scope", scope, "--tag", "Status:Published");
  const [made, refused] = await Promise.all([
    create("notes:read:self"),
    create("notes:write:self"),
  ]);
  expect(made).toMatchObject({ code: 0, out: expect.stringMatching(/^padpat_\S+$/) });
  expect(made.err).toContain("Reads only: #status:published");
  expect(refused.code).not.toBe(0);
  expect(refused.err).toContain("notes:write:self");
  expect((await pad("list")).out).toMatch(/Blog {2}\[1 scopes\].* only #status:published/);
});
