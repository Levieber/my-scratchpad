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
import { ClientConfig } from "@/config/client";
import { McpHttpConfig } from "@/config/mcp-http";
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
    expect(Option.isNone(config.token)).toBe(true);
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

  test("recurring days are read in PAD_TZ, UTC without it; a name that is no zone fails", async () => {
    expect((await server()).timeZone).toBe("UTC");
    expect((await server({ PAD_TZ: "America/Sao_Paulo" })).timeZone).toBe("America/Sao_Paulo");
    const exit = await Effect.runPromiseExit(ServerConfig.parse(env({ PAD_TZ: "Mars/Olympus" })));
    expect(Exit.isFailure(exit)).toBe(true);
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
    expect(Option.isNone((await server()).backupBucket)).toBe(true);
    const bucket = {
      PAD_BACKUP_BUCKET: "pad-backups-x1",
      PAD_BACKUP_ENDPOINT: "https://t3.storageapi.dev",
      PAD_BACKUP_ACCESS_KEY_ID: "key",
      PAD_BACKUP_SECRET_ACCESS_KEY: "s3cret",
    };
    const config = Option.getOrThrow((await server(bucket)).backupBucket);
    expect(config).toMatchObject({ bucket: "pad-backups-x1", region: "auto", urlStyle: "virtual" });
    expect(Redacted.value(config.secretAccessKey)).toBe("s3cret");
    expect(Bun.inspect(config)).not.toContain("s3cret");
    const half = await Effect.runPromiseExit(
      ServerConfig.parse(env({ PAD_BACKUP_BUCKET: "pad-backups-x1" })),
    );
    expect(Exit.isFailure(half)).toBe(true);
  });

  test("the token is redacted, and an empty one is no token", async () => {
    const { token } = await server({ PAD_TOKEN: "s3cret" });
    expect(Option.map(token, Redacted.value)).toEqual(Option.some("s3cret"));
    expect(Bun.inspect({ token })).not.toContain("s3cret");
    expect(Option.isNone((await server({ PAD_TOKEN: "" })).token)).toBe(true);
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

describe("MCP over HTTP config", () => {
  const mcp = (vars: Record<string, string> = {}) =>
    Effect.runPromise(McpHttpConfig.parse(env(vars)));

  test("locally: loopback on 7778, where the API's 7777 isn't", async () => {
    expect(await mcp({ PAD_PORT: "7777" })).toMatchObject({
      host: "127.0.0.1",
      port: 7778,
      publicUrl: "http://127.0.0.1:7778",
    });
    expect(await mcp({ PAD_MCP_PORT: "9001" })).toMatchObject({
      port: 9001,
      publicUrl: "http://127.0.0.1:9001",
    });
  });

  test("on Railway: the platform's port on every interface, at the service's own domain", async () => {
    expect(
      await mcp({
        PORT: "8080",
        PAD_MCP_PORT: "9001",
        RAILWAY_PUBLIC_DOMAIN: "mcp.up.railway.app",
      }),
    ).toMatchObject({ host: "0.0.0.0", port: 8080, publicUrl: "https://mcp.up.railway.app" });
  });

  test("PAD_MCP_URL wins, as an origin; a path or junk fails instead of being used", async () => {
    const config = await mcp({
      PAD_MCP_URL: "https://pad-mcp.example.com/",
      RAILWAY_PUBLIC_DOMAIN: "x.up.railway.app",
    });
    expect(config.publicUrl).toBe("https://pad-mcp.example.com");
    expect((await mcp({ PAD_MCP_URL: "" })).publicUrl).toBe("http://127.0.0.1:7778");
    for (const bad of ["https://pad.example.com/mcp", "pad.example.com", "ftp://pad.example.com"])
      expect(
        Exit.isFailure(await Effect.runPromiseExit(McpHttpConfig.parse(env({ PAD_MCP_URL: bad })))),
      ).toBe(true);
  });

  test("no fixed author unless PAD_AUTHOR is set: each client writes as its own name", async () => {
    expect(Option.isNone((await mcp()).author)).toBe(true);
    expect(Option.isNone((await mcp({ PAD_AUTHOR: "" })).author)).toBe(true);
    expect((await mcp({ PAD_AUTHOR: "ops-bot" })).author).toEqual(Option.some("ops-bot"));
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
        McpHttpConfig.parse(
          env({ PAD_OAUTH_REDIRECTS: `https://claude.ai/api/mcp/auth_callback,${bad}` }),
        ),
      );
      expect([bad, Exit.isFailure(exit)]).toEqual([bad, true]);
      expect(String(Exit.isFailure(exit) && exit.cause)).toContain(bad);
    }
    const blank = await Effect.runPromiseExit(
      McpHttpConfig.parse(env({ PAD_OAUTH_REDIRECTS: " , " })),
    );
    expect(Exit.isFailure(blank)).toBe(true);
  });

  test("the signing secret is optional and redacted", async () => {
    expect(Option.isNone((await mcp()).oauthSecret)).toBe(true);
    const { oauthSecret } = await mcp({ PAD_OAUTH_SECRET: "rotate-me" });
    expect(Option.map(oauthSecret, Redacted.value)).toEqual(Option.some("rotate-me"));
    expect(Bun.inspect({ oauthSecret })).not.toContain("rotate-me");
  });
});

describe("who pad writes as", () => {
  test("PAD_AUTHOR, else the human, whichever agent runs it", async () => {
    const author = (vars: Record<string, string>) => Effect.runPromise(Author.parse(env(vars)));
    expect(await author({ PAD_AUTHOR: "codex" })).toBe("codex");
    expect(await author({})).toBe("human");
    expect(await author({ CLAUDECODE: "1" })).toBe("human");
  });
});
