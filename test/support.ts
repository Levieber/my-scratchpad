// Shared test fixtures: the real server and store, built from the same layers production uses, on
// an in-memory database. Each fixture owns a ManagedRuntime, so `run` reaches its services directly.
import { join } from "node:path";

import * as Effect from "effect/Effect";
import * as HttpServer from "effect/http/HttpServer";
import * as Layer from "effect/Layer";
import * as Logger from "effect/Logger";
import * as ManagedRuntime from "effect/ManagedRuntime";
import * as Redacted from "effect/Redacted";
import * as TestClock from "effect/testing/TestClock";

import { mcpRoutes } from "@/mcp/http";
import type { Bucket } from "@/server/backups";
import { serverLayer } from "@/server/serve";
import { Store } from "@/server/storage/store";

/** The repository root, for tests that run the real `pad` or the MCP server from source. */
export const ROOT = join(import.meta.dir, "..");

/**
 * The environment of a process a test starts: this one's without the `PAD_*` settings the shell
 * may export (an agent session sets PAD_AUTHOR, a person PAD_TOKEN or PAD_URL), `RAILWAY_*`
 * (a `railway run` shell's commit would win over the checkout's in a build), or color-forcing vars
 * (`bun test --parallel` injects `FORCE_COLOR=1`, which wraps CLI stderr in ANSI codes), plus `set`.
 */
export function spawnEnv(set: Record<string, string> = {}): Record<string, string> {
  const inherited = Object.entries(process.env).filter(
    (entry): entry is [string, string] =>
      !/^(PAD|RAILWAY)_/.test(entry[0]) &&
      entry[0] !== "FORCE_COLOR" &&
      entry[0] !== "CLICOLOR_FORCE" &&
      entry[1] !== undefined,
  );
  // A spawned `pad` never asks GitHub whether it is current, unless a test says it should.
  return { ...Object.fromEntries(inherited), PAD_NO_UPDATE_CHECK: "1", ...set };
}

const runner =
  <R>(runtime: ManagedRuntime.ManagedRuntime<R, unknown>) =>
  <A, E>(effect: Effect.Effect<A, E, R>) =>
    runtime.runPromise(effect);

/** A store on a fresh database, with a clock the test moves by hand (TestClock). */
export async function testStore(start = "2026-09-29T10:00:00.000Z") {
  const runtime = ManagedRuntime.make(Store.layer(":memory:").pipe(Layer.merge(TestClock.layer())));
  const run = runner(runtime);
  await run(TestClock.setTime(Date.parse(start)));
  return {
    run,
    advance: (ms: number) => run(TestClock.adjust(ms)),
    dispose: () => runtime.dispose(),
  };
}

/**
 * The API on a random port, on a fresh database. What the server logs is kept in `logs` (as
 * `Logger.formatStructured` shapes it) instead of printed.
 */
export async function testServer({
  token,
  development,
  prebuilt,
  maxImportBytes,
  publicUrl,
  bucket,
  oauthRedirects,
  mcp,
  db = ":memory:",
}: {
  db?: string | undefined;
  token?: string | undefined;
  development?: boolean | undefined;
  prebuilt?: string | undefined;
  maxImportBytes?: number | undefined;
  publicUrl?: string | undefined;
  bucket?: Bucket | undefined;
  oauthRedirects?: readonly string[] | undefined;
  /** Mount the remote MCP server on it (as src/services.ts does); `apiUrl` is where its tools call. */
  mcp?: { apiUrl?: string; oauthRedirects?: readonly string[] } | undefined;
} = {}) {
  const address = HttpServer.addressFormattedWith(Effect.succeed);
  const logs: LogEntry[] = [];
  const sink = Logger.map(Logger.formatStructured, (entry) => void logs.push(entry));
  const runtime = ManagedRuntime.make(
    serverLayer({
      token: token === undefined ? undefined : Redacted.make(token),
      development,
      prebuilt,
      maxImportBytes,
      publicUrl,
      bucket,
      oauthRedirects,
      ...(mcp && {
        // They name the address they are served at. It is read from the bound server: a port chosen
        // beforehand could be given to another test's server before this one takes it.
        extraRoutes: Layer.orDie(
          Layer.unwrap(
            Effect.map(address, (origin) =>
              mcpRoutes({
                apiUrl: mcp.apiUrl ?? origin,
                publicUrl: origin,
                oauthRedirects: mcp.oauthRedirects,
              }),
            ),
          ),
        ),
      }),
    }).pipe(Layer.provideMerge(Store.layer(db)), Layer.provide(Logger.layer([sink]))),
  );
  const run = runner(runtime);
  const url = new URL(await run(address));
  return { url, run, logs, stop: () => runtime.dispose() };
}

type LogEntry = {
  level: string;
  message: unknown;
  cause: string | undefined;
  annotations: Record<string, unknown>;
};

/**
 * An address nothing answers at: its port is held and every connection dropped. A port that was
 * only just closed could be given to a server another test starts.
 */
export function unreachable() {
  const listener = Bun.listen({
    hostname: "127.0.0.1",
    port: 0,
    socket: { open: (socket) => socket.terminate(), data: () => {} },
  });
  return {
    url: `http://127.0.0.1:${listener.port}`,
    [Symbol.dispose]: () => listener.stop(true),
  };
}

export type TestServer = Awaited<ReturnType<typeof testServer>>;

/** The API as a test or a scenario calls it: JSON in, JSON out, no token; a refusal throws. */
export type Api = <T = any>(
  method: string,
  path: string,
  body?: unknown,
  author?: string,
) => Promise<T>;

/**
 * The API of the server at `url`, written as `by` unless a call names its author; with `token`,
 * signed with it.
 */
export const apiOn =
  (url: URL, by = "human", token?: string): Api =>
  async (method, path, body, author = by) => {
    const init: RequestInit = {
      method,
      headers: {
        "content-type": "application/json",
        "x-pad-author": author,
        ...(token !== undefined && { authorization: `Bearer ${token}` }),
      },
    };
    if (body !== undefined) init.body = JSON.stringify(body);
    const res = await fetch(new URL(path, url), init);
    if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`);
    return res.status === 204 ? undefined : res.json();
  };

/** A bucket in memory, for backups: `objects` is what it holds, `down` makes every call fail. */
export function memoryBucket() {
  const objects = new Map<string, Uint8Array>();
  const state = { down: false };
  const check = () => {
    if (state.down) throw new Error("bucket down");
  };
  const bucket: Bucket = {
    list: async (prefix) => {
      check();
      return [...objects]
        .filter(([key]) => key.startsWith(prefix))
        .map(([key, data]) => ({ key, size: data.byteLength }));
    },
    write: async (key, data) => {
      check();
      objects.set(key, data);
    },
    read: async (key) => {
      check();
      return objects.get(key);
    },
    remove: async (key) => {
      check();
      objects.delete(key);
    },
  };
  return { bucket, objects, state };
}
