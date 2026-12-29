import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import * as ConfigProvider from "effect/ConfigProvider";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";

import { Author } from "@/cli/root";
import { ClientConfig, updateCheckOff } from "@/config/client";
import { oauthRedirects } from "@/config/oauth";
import { ServerConfig } from "@/config/server";

const env = (vars: Record<string, string>) =>
  ConfigProvider.fromEnvRecord({ HOME: "/home/u", ...vars });

const server = (vars: Record<string, string> = {}) =>
  Effect.runPromise(ServerConfig.parse(env({ XDG_DATA_HOME: "/data", ...vars })));

describe("server config", () => {
  test("defaults to loopback on 7777 with the database under XDG_DATA_HOME", async () => {
    const config = await server();
    expect([config.host, config.port, config.db]).toEqual([
      "127.0.0.1",
      7777,
      "/data/scratchpad/pad.db",
    ]);
    expect(Option.isNone(config.setupToken)).toBe(true);
    expect(config.production).toBe(false);
  });

  test("a platform PORT listens on every interface; PAD_* settings win", async () => {
    expect(await server({ PORT: "8080" })).toMatchObject({ host: "0.0.0.0", port: 8080 });
    expect(await server({ PORT: "8080", PAD_PORT: "9000", PAD_HOST: "::1" })).toMatchObject({
      host: "::1",
      port: 9000,
    });
  });

  test("a malformed port fails instead of falling back", async () => {
    const exit = await Effect.runPromiseExit(ServerConfig.parse(env({ PAD_PORT: "abc" })));
    expect(Exit.isFailure(exit)).toBe(true);
  });

  test("an import may send 64 MiB unless the operator says otherwise; a malformed limit fails", async () => {
    expect((await server()).maxImportBytes).toBe(64 * 1024 * 1024);
    expect((await server({ PAD_MAX_IMPORT_BYTES: "1000" })).maxImportBytes).toBe(1000);
    const exit = await Effect.runPromiseExit(
      ServerConfig.parse(env({ PAD_MAX_IMPORT_BYTES: "lots" })),
    );
    expect(Exit.isFailure(exit)).toBe(true);
  });

  test("a file may hold 10 MiB and an account 1 GiB unless the operator says otherwise", async () => {
    expect((await server()).fileLimits).toEqual({
      maxBytes: 10 * 1024 ** 2,
      quotaBytes: 1024 ** 3,
    });
    expect(
      (await server({ PAD_MAX_FILE_BYTES: "10", PAD_FILE_QUOTA_BYTES: "20" })).fileLimits,
    ).toEqual({ maxBytes: 10, quotaBytes: 20 });
  });

  test("recurring days are read in PAD_TZ, UTC without it; a name that is no zone fails", async () => {
    expect((await server()).timeZone).toBe("UTC");
    expect((await server({ PAD_TZ: "America/Sao_Paulo" })).timeZone).toBe("America/Sao_Paulo");
    const exit = await Effect.runPromiseExit(ServerConfig.parse(env({ PAD_TZ: "Mars/Olympus" })));
    expect(Exit.isFailure(exit)).toBe(true);
  });

  test("trustCfProxy is off by default and enabled only by PAD_TRUST_CF_PROXY=1 or true", async () => {
    expect((await server()).trustCfProxy).toBe(false);
    expect((await server({ PAD_TRUST_CF_PROXY: "0" })).trustCfProxy).toBe(false);
    expect((await server({ PAD_TRUST_CF_PROXY: "1" })).trustCfProxy).toBe(true);
    expect((await server({ PAD_TRUST_CF_PROXY: "true" })).trustCfProxy).toBe(true);
    expect((await server({ PAD_TRUST_CF_PROXY: "TRUE" })).trustCfProxy).toBe(true);
  });

  test("share links are on PAD_PUBLIC_URL, else Railway's domain, else no origin is set", async () => {
    expect(Option.isNone((await server()).publicUrl)).toBe(true);
    expect((await server({ RAILWAY_PUBLIC_DOMAIN: "pad.up.railway.app" })).publicUrl).toEqual(
      Option.some("https://pad.up.railway.app"),
    );
    expect(
      (await server({ PAD_PUBLIC_URL: "https://pad.example.com/", RAILWAY_PUBLIC_DOMAIN: "x" }))
        .publicUrl,
    ).toEqual(Option.some("https://pad.example.com"));
    const exit = await Effect.runPromiseExit(
      ServerConfig.parse(env({ PAD_PUBLIC_URL: "https://pad.example.com/s" })),
    );
    expect(Exit.isFailure(exit)).toBe(true);
  });

  test("backups need a bucket, and with one its endpoint and keys; the secret is redacted", async () => {
    expect(Option.isNone((await server()).buckets.backups)).toBe(true);
    const bucket = {
      PAD_BACKUP_BUCKET: "pad-backups-x1",
      PAD_BACKUP_ENDPOINT: "https://t3.storageapi.dev",
      PAD_BACKUP_ACCESS_KEY_ID: "key",
      PAD_BACKUP_SECRET_ACCESS_KEY: "s3cret",
    };
    const config = Option.getOrThrow((await server(bucket)).buckets.backups);
    expect(config).toMatchObject({ bucket: "pad-backups-x1", region: "auto", urlStyle: "virtual" });
    expect(Redacted.value(config.secretAccessKey)).toBe("s3cret");
    expect(Bun.inspect(config)).not.toContain("s3cret");
    const half = await Effect.runPromiseExit(
      ServerConfig.parse(env({ PAD_BACKUP_BUCKET: "pad-backups-x1" })),
    );
    expect(Exit.isFailure(half)).toBe(true);
  });

  test("files share the backups' bucket unless they have their own, which borrows none of its settings", async () => {
    const bucket = (prefix: string) => ({
      [`${prefix}_BUCKET`]: `${prefix}-x1`,
      [`${prefix}_ENDPOINT`]: "https://t3.storageapi.dev",
      [`${prefix}_ACCESS_KEY_ID`]: "key",
      [`${prefix}_SECRET_ACCESS_KEY`]: "s3cret",
    });
    const names = async (vars: Record<string, string>) => {
      const { backups, files } = (await server(vars)).buckets;
      return [backups, files].map((b) => Option.getOrUndefined(b)?.bucket);
    };
    const [backup, file] = [bucket("PAD_BACKUP"), bucket("PAD_FILE")];
    expect(await names({})).toEqual([undefined, undefined]);
    expect(await names(backup)).toEqual(["PAD_BACKUP-x1", "PAD_BACKUP-x1"]);
    expect(await names({ ...backup, ...file })).toEqual(["PAD_BACKUP-x1", "PAD_FILE-x1"]);
    expect(await names(file)).toEqual([undefined, "PAD_FILE-x1"]);
    const half = await Effect.runPromiseExit(
      ServerConfig.parse(env({ ...backup, PAD_FILE_BUCKET: "x" })),
    );
    expect(Exit.isFailure(half)).toBe(true);
  });

  test("the setup token is redacted, and an empty one is no setup token", async () => {
    const { setupToken } = await server({ PAD_SETUP_TOKEN: "s3cret" });
    expect(Option.map(setupToken, Redacted.value)).toEqual(Option.some("s3cret"));
    expect(Bun.inspect({ setupToken })).not.toContain("s3cret");
    expect(Option.isNone((await server({ PAD_SETUP_TOKEN: "" })).setupToken)).toBe(true);
  });
});

describe("client config", () => {
  const load = (vars: Record<string, string>) =>
    Effect.runPromise(
      Effect.gen(function* () {
        return yield* ClientConfig;
      }).pipe(Effect.provide(ClientConfig.layer), Effect.provide(ConfigProvider.layer(env(vars)))),
    );

  test("pad login's file is used unless the environment says otherwise", async () => {
    const dir = mkdtempSync(join(tmpdir(), "pad-config-"));
    try {
      mkdirSync(join(dir, "scratchpad"));
      writeFileSync(
        join(dir, "scratchpad", "config.json"),
        JSON.stringify({ url: "https://pad.example/", token: "from-file" }),
      );
      const fromFile = await load({ XDG_CONFIG_HOME: dir });
      expect(fromFile.url).toBe("https://pad.example");
      expect(Option.map(fromFile.token, Redacted.value)).toEqual(Option.some("from-file"));

      const fromEnv = await load({ XDG_CONFIG_HOME: dir, PAD_URL: "http://x:1", PAD_TOKEN: "t" });
      expect(fromEnv.url).toBe("http://x:1");
      expect(Option.map(fromEnv.token, Redacted.value)).toEqual(Option.some("t"));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("a saved token is only for the server it was saved with", async () => {
    const dir = mkdtempSync(join(tmpdir(), "pad-config-"));
    try {
      mkdirSync(join(dir, "scratchpad"));
      const keep = (file: object) =>
        writeFileSync(join(dir, "scratchpad", "config.json"), JSON.stringify(file));
      const tokenWith = async (vars: Record<string, string>) =>
        Option.getOrNull(
          Option.map((await load({ XDG_CONFIG_HOME: dir, ...vars })).token, Redacted.value),
        );
      keep({ url: "https://pad.example/", token: "saved" });
      expect(await tokenWith({ PAD_URL: "https://elsewhere.example" })).toBeNull();
      expect(await tokenWith({ PAD_URL: "https://pad.example" })).toBe("saved");
      expect(await tokenWith({ PAD_URL: "https://elsewhere.example", PAD_TOKEN: "t" })).toBe("t");

      // A file that names no server is the local one's.
      keep({ token: "local" });
      expect(await tokenWith({})).toBe("local");
      expect(await tokenWith({ PAD_URL: "https://elsewhere.example" })).toBeNull();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("PAD_TOKEN_FILE and an agent's own file are read in place of pad login's", async () => {
    const dir = mkdtempSync(join(tmpdir(), "pad-config-"));
    try {
      mkdirSync(join(dir, "scratchpad"));
      writeFileSync(
        join(dir, "scratchpad", "config.json"),
        JSON.stringify({ url: "https://pad.example", token: "operator" }),
      );
      const own = join(dir, "agent.json");
      writeFileSync(own, JSON.stringify({ url: "https://agent.example", token: "narrow" }));
      const viaEnv = await load({ XDG_CONFIG_HOME: dir, PAD_TOKEN_FILE: own });
      expect(viaEnv.path).toBe(own);
      expect(viaEnv.url).toBe("https://agent.example");
      expect(Option.map(viaEnv.token, Redacted.value)).toEqual(Option.some("narrow"));

      // A token or address left in the agent's shell doesn't override the file it was pointed at.
      const shell = await load({
        XDG_CONFIG_HOME: dir,
        PAD_TOKEN_FILE: own,
        PAD_TOKEN: "operator",
        PAD_URL: "http://elsewhere:1",
      });
      expect(shell.url).toBe("https://agent.example");
      expect(Option.map(shell.token, Redacted.value)).toEqual(Option.some("narrow"));

      const viaLayer = await Effect.runPromise(
        Effect.gen(function* () {
          return yield* ClientConfig;
        }).pipe(
          Effect.provide(ClientConfig.layerAt({ file: own })),
          Effect.provide(ConfigProvider.layer(env({ XDG_CONFIG_HOME: dir }))),
        ),
      );
      expect(Option.map(viaLayer.token, Redacted.value)).toEqual(Option.some("narrow"));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("PAD_AGENT reads the agent's own sign-in, and no other when it has none", async () => {
    const dir = mkdtempSync(join(tmpdir(), "pad-config-"));
    try {
      mkdirSync(join(dir, "scratchpad", "agents"), { recursive: true });
      const keep = (name: string, file: object) =>
        writeFileSync(join(dir, "scratchpad", name), JSON.stringify(file));
      keep("config.json", { url: "https://pad.example", token: "operator" });
      keep("agents/claude-code.json", {
        url: "https://agent.example",
        token: "narrow",
        author: "claude",
        caller: "claude-code",
      });
      const operators = { XDG_CONFIG_HOME: dir, PAD_TOKEN: "operator", PAD_URL: "http://x:1" };
      const agent = await load({ ...operators, PAD_AGENT: "claude-code", PAD_TOKEN_FILE: "/x" });
      expect([agent.url, Option.map(agent.token, Redacted.value)]).toEqual([
        "https://agent.example",
        Option.some("narrow"),
      ]);
      expect(Option.getOrNull(agent.profile)).toEqual({
        name: "claude-code",
        author: "claude",
        caller: "claude-code",
        missing: false,
      });

      // Never the person's, whatever else is at hand.
      const none = await load({ ...operators, PAD_AGENT: "codex" });
      expect(Option.isNone(none.token)).toBe(true);
      expect(Option.getOrNull(none.profile)).toMatchObject({ name: "codex", missing: true });

      const person = await load({ XDG_CONFIG_HOME: dir });
      expect(Option.isNone(person.profile)).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("a browser sign-in is what authenticates only when no token is given", async () => {
    const dir = mkdtempSync(join(tmpdir(), "pad-config-"));
    try {
      mkdirSync(join(dir, "scratchpad"));
      const oauth = {
        client_id: "pad_c",
        access_token: "padat_a",
        refresh_token: "padrt_r",
        expires_at: 1,
      };
      writeFileSync(
        join(dir, "scratchpad", "config.json"),
        JSON.stringify({ url: "https://pad.example", oauth }),
      );
      const signedIn = await load({ XDG_CONFIG_HOME: dir });
      expect(Option.getOrNull(signedIn.oauth)).toEqual(oauth);
      expect(Option.isNone(signedIn.token)).toBe(true);

      // Another server than the one that issued it is never handed it.
      const elsewhere = await load({ XDG_CONFIG_HOME: dir, PAD_URL: "https://evil.example" });
      expect(Option.isNone(elsewhere.oauth)).toBe(true);
      expect(Option.isNone(elsewhere.token)).toBe(true);

      const withToken = await load({ XDG_CONFIG_HOME: dir, PAD_TOKEN: "t" });
      expect(Option.isNone(withToken.oauth)).toBe(true);
      expect(Option.map(withToken.token, Redacted.value)).toEqual(Option.some("t"));
    } finally {
      rmSync(dir, { recursive: true });
    }
  });

  test("without a login, the local server on the configured port", async () => {
    const config = await load({ XDG_CONFIG_HOME: "/nonexistent", PAD_PORT: "7000" });
    expect(config.url).toBe("http://127.0.0.1:7000");
    expect(Option.isNone(config.token)).toBe(true);
  });
});

describe("OAuth redirects config", () => {
  const mcp = async (vars: Record<string, string> = {}) => ({
    oauthRedirects: await Effect.runPromise(oauthRedirects.parse(env(vars))),
  });

  test("PAD_OAUTH_REDIRECTS: unset, claude.ai's callbacks; set, exactly the listed URIs", async () => {
    const claude = [
      "https://claude.ai/api/mcp/auth_callback",
      "https://claude.com/api/mcp/auth_callback",
    ];
    expect((await mcp()).oauthRedirects).toEqual(claude);
    expect((await mcp({ PAD_OAUTH_REDIRECTS: "" })).oauthRedirects).toEqual(claude);
    expect(
      (
        await mcp({
          PAD_OAUTH_REDIRECTS:
            " https://chatgpt.com/connector_platform_oauth_redirect ,cursor://anysphere.cursor-retrieval/oauth/user-callback,,http://localhost:3000/cb",
        })
      ).oauthRedirects,
    ).toEqual([
      "https://chatgpt.com/connector_platform_oauth_redirect",
      "cursor://anysphere.cursor-retrieval/oauth/user-callback",
      "http://localhost:3000/cb",
    ]);
  });

  test("a bad PAD_OAUTH_REDIRECTS entry stops startup, named, with no fallback", async () => {
    for (const bad of [
      "/relative/callback",
      "not a uri",
      "https://app.example/cb#frag",
      "http://app.example/cb",
      "javascript:alert(1)",
      "data:text/plain;hi",
    ]) {
      const exit = await Effect.runPromiseExit(
        oauthRedirects.parse(
          env({ PAD_OAUTH_REDIRECTS: `https://claude.ai/api/mcp/auth_callback,${bad}` }),
        ),
      );
      expect([bad, Exit.isFailure(exit)]).toEqual([bad, true]);
      expect(String(Exit.isFailure(exit) && exit.cause)).toContain(bad);
    }
    const blank = await Effect.runPromiseExit(
      oauthRedirects.parse(env({ PAD_OAUTH_REDIRECTS: " , " })),
    );
    expect(Exit.isFailure(blank)).toBe(true);
  });
});

test("PAD_NO_UPDATE_CHECK is a switch: empty, 0 and false leave the check on", async () => {
  const off = (vars: Record<string, string>) => Effect.runPromise(updateCheckOff.parse(env(vars)));
  for (const value of ["1", "yes"])
    expect([value, await off({ PAD_NO_UPDATE_CHECK: value })]).toEqual([value, true]);
  for (const value of ["", "0", "false", "FALSE"])
    expect([value, await off({ PAD_NO_UPDATE_CHECK: value })]).toEqual([value, false]);
  expect(await off({})).toBe(false);
});

describe("who pad writes as", () => {
  test("PAD_AUTHOR, else the human, whichever agent runs it", async () => {
    const author = (vars: Record<string, string>) => Effect.runPromise(Author.parse(env(vars)));
    expect(await author({ PAD_AUTHOR: "codex" })).toBe("codex");
    expect(await author({})).toBe("human");
    expect(await author({ CLAUDECODE: "1" })).toBe("human");
  });
});
