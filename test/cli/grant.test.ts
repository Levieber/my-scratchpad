import { describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { dropGrant, ensureGrant, scopesFor, type Ways } from "@integrations/agents/setup/grant";

import { NoOAuth } from "@/client/oauth";
import {
  AGENT_SCOPES,
  type AskedAttribution,
  GRANTABLE_SCOPES,
  type StoredOAuth,
} from "@/modules/access/domain/oauth";

const URL = "https://pad.example";
/** What the sign-in asks to write as. */
const writes = { author: "codex", caller: "codex-cli" };

const fake = () => {
  const calls = {
    logins: [] as { name: string; scopes: readonly string[]; writes: AskedAttribution }[],
    revoked: [] as string[],
  };
  let n = 0;
  let ended = false;
  const ways: Ways = {
    show: () => {},
    login: async (_url, _show, { clientName, scopes, writes: asked }) => {
      calls.logins.push({ name: clientName, scopes, writes: asked });
      n += 1;
      return {
        client_id: `c${n}`,
        access_token: `at${n}`,
        refresh_token: `rt${n}`,
        expires_at: 1,
      } satisfies StoredOAuth;
    },
    revoke: async (_url, grant) => {
      calls.revoked.push(grant.client_id);
    },
    renew: async (_path, _url, grant) => (ended ? undefined : grant),
  };
  return { ways, calls, end: () => (ended = true) };
};

const folder = () => mkdtempSync(join(tmpdir(), "pad-grant-"));

describe("an agent's scopes", () => {
  test("read and non-destructive write only", () => {
    expect(AGENT_SCOPES.toSorted()).toEqual(
      (
        [
          "notes:read:self",
          "notes:write:self",
          "views:read:self",
          "views:write:self",
          "shares:read:self",
          "trash:read:self",
          "trash:restore:self",
          "activity:read:self",
          "files:read:self",
          "files:write:self",
        ] as const
      ).toSorted(),
    );
    for (const withheld of [
      "notes:delete:self",
      "shares:write:self",
      "trash:purge:self",
      "activity:revert:self",
      "recurring:run:self",
      "export:read:self",
      "import:write:self",
      "backups:read:self",
      "backups:write:all",
      "sessions:manage:self",
    ])
      expect(AGENT_SCOPES as readonly string[]).not.toContain(withheld);
    for (const scope of AGENT_SCOPES) expect(GRANTABLE_SCOPES).toContain(scope);
  });

  test("--scope adds to them, once, and refuses what no app can be given", () => {
    expect(scopesFor([])).toEqual([...AGENT_SCOPES]);
    const wider = scopesFor(["notes:delete:self", "notes:read:self"]);
    expect(wider).toContain("notes:delete:self");
    expect(wider.length).toBe(AGENT_SCOPES.length + 1);
    expect(() => scopesFor(["sessions:manage:self"])).toThrow("sessions:manage:self");
    expect(() => scopesFor(["nope"])).toThrow("nope");
  });
});

describe("an agent's sign-in", () => {
  test("is approved under the agent's name and kept in a private file", async () => {
    const dir = folder();
    try {
      const path = join(dir, "agents", "codex.json");
      const { ways, calls } = fake();
      const how = await ensureGrant(
        { name: "codex", path, url: `${URL}/`, scopes: scopesFor([]), writes },
        ways,
      );
      expect(how).toBe("granted");
      expect(calls.logins).toEqual([
        {
          name: "codex",
          scopes: scopesFor([]),
          // One sign-in for its MCP server and its pad.
          writes: { ...writes, clients: ["mcp", "pad"] },
        },
      ]);
      expect(statSync(path).mode & 0o777).toBe(0o600);
      expect(JSON.parse(readFileSync(path, "utf8"))).toMatchObject({
        url: URL,
        oauth: { client_id: "c1" },
        scopes: scopesFor([]),
        ...writes,
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("is kept when it is already the one asked for", async () => {
    const dir = folder();
    try {
      const path = join(dir, "codex.json");
      const { ways, calls } = fake();
      const options = { name: "codex", path, url: URL, scopes: scopesFor([]), writes };
      await ensureGrant(options, ways);
      expect(await ensureGrant(options, ways)).toBe("kept");
      expect(calls.logins.length).toBe(1);
      expect(calls.revoked).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("is made again when the server no longer holds it", async () => {
    const dir = folder();
    try {
      const path = join(dir, "codex.json");
      const { ways, calls, end } = fake();
      const options = { name: "codex", path, url: URL, scopes: scopesFor([]), writes };
      await ensureGrant(options, ways);
      end();
      expect(await ensureGrant(options, ways)).toBe("granted");
      expect(calls.logins.length).toBe(2);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("is replaced, the old one revoked, when other scopes are asked for", async () => {
    const dir = folder();
    try {
      const path = join(dir, "codex.json");
      const { ways, calls } = fake();
      await ensureGrant({ name: "codex", path, url: URL, scopes: scopesFor([]), writes }, ways);
      const wider = scopesFor(["notes:delete:self"]);
      expect(
        await ensureGrant({ name: "codex", path, url: URL, scopes: wider, writes }, ways),
      ).toBe("granted");
      expect(calls.revoked).toEqual(["c1"]);
      expect(JSON.parse(readFileSync(path, "utf8"))).toMatchObject({
        oauth: { client_id: "c2" },
        scopes: wider,
      });
      // Re-running without --scope narrows it again.
      await ensureGrant({ name: "codex", path, url: URL, scopes: scopesFor([]), writes }, ways);
      expect(calls.revoked).toEqual(["c1", "c2"]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("is made again when it was made to write as another, or before it said as whom", async () => {
    const dir = folder();
    try {
      const path = join(dir, "codex.json");
      const { ways, calls } = fake();
      const options = { name: "codex", path, url: URL, scopes: scopesFor([]), writes };
      await ensureGrant(options, ways);
      const { author: _, caller: __, ...before } = JSON.parse(readFileSync(path, "utf8"));
      writeFileSync(path, JSON.stringify(before));
      expect(await ensureGrant(options, ways)).toBe("granted");
      expect(calls.revoked).toEqual(["c1"]);
      expect(JSON.parse(readFileSync(path, "utf8"))).toMatchObject(writes);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("a refused approval leaves the old sign-in as it was", async () => {
    const dir = folder();
    try {
      const path = join(dir, "codex.json");
      const { ways, calls } = fake();
      await ensureGrant({ name: "codex", path, url: URL, scopes: scopesFor([]), writes }, ways);
      const refusing: Ways = {
        ...ways,
        login: async () => {
          throw new Error("denied");
        },
      };
      const failure = await ensureGrant(
        { name: "codex", path, url: URL, scopes: scopesFor(["notes:delete:self"]), writes },
        refusing,
      ).catch((error: unknown) => error);
      expect((failure as Error).message).toBe("denied");
      expect(calls.revoked).toEqual([]);
      expect(JSON.parse(readFileSync(path, "utf8")).oauth.client_id).toBe("c1");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("a server that asks for no token needs none: the file only names it", async () => {
    const dir = folder();
    try {
      const path = join(dir, "codex.json");
      const { ways } = fake();
      const open: Ways = {
        ...ways,
        login: async () => {
          throw new NoOAuth("none");
        },
      };
      expect(
        await ensureGrant({ name: "codex", path, url: URL, scopes: scopesFor([]), writes }, open),
      ).toBe("open");
      expect(JSON.parse(readFileSync(path, "utf8"))).toEqual({ url: URL, ...writes });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("is revoked and its file removed with the agent", async () => {
    const dir = folder();
    try {
      const path = join(dir, "codex.json");
      const { ways, calls } = fake();
      await ensureGrant({ name: "codex", path, url: URL, scopes: scopesFor([]), writes }, ways);
      await dropGrant(path, ways);
      expect(calls.revoked).toEqual(["c1"]);
      expect(existsSync(path)).toBe(false);
      await dropGrant(path, ways);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
