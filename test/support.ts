// Shared test fixtures: the real server and store, built from the same layers production uses, on
// an in-memory database. Each fixture owns a ManagedRuntime, so `run` reaches its services directly.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import * as Effect from "effect/Effect";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServer from "effect/http/HttpServer";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as Layer from "effect/Layer";
import * as Logger from "effect/Logger";
import * as ManagedRuntime from "effect/ManagedRuntime";
import * as Redacted from "effect/Redacted";
import * as TestClock from "effect/testing/TestClock";

import { serverLayer } from "@/app/server/serve";
import { Store } from "@/app/storage/store";
import { mcpRoutes } from "@/mcp/http";
import type { Origin } from "@/modules/access/domain/author";
import { ADMIN_SCOPES } from "@/modules/access/domain/scopes";
import { hashOpaqueToken, hashPassword } from "@/modules/access/server/auth";
import { DEFAULT_OWNER_ID } from "@/modules/access/storage/users";
import type { FileLimits } from "@/modules/files/domain/files";
import type { Bucket, Buckets } from "@/shared/server/bucket";

export const TEST_OWNER = { username: "owner", password: "correct-horse-battery" } as const;

let cachedOwnerHash: Promise<string> | undefined;
export const ensureTestOwner = async (server: TestServer) => {
  const needs = await server.run(Effect.flatMap(Store, (s) => s.needsSetup));
  if (!needs) return;
  cachedOwnerHash ??= hashPassword(TEST_OWNER.password);
  const passwordHash = await cachedOwnerHash;
  await server.run(
    Effect.flatMap(Store, (s) => s.setupOwner({ username: TEST_OWNER.username, passwordHash })),
  );
};

export const ownerSessionCookies = async (
  server: TestServer,
  headers: Record<string, string> = {},
) => {
  await ensureTestOwner(server);
  const res = await fetch(new URL("/api/session", server.url), {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(TEST_OWNER),
  });
  return res;
};

/** The initial owner's scoped store, for tests exercising storage directly. */
export const ownerStore = Effect.map(Store, (s) => s.forUser(DEFAULT_OWNER_ID));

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

/**
 * Which server answered. Every test server stamps its API responses with `x-test-server`, and a
 * fetch that comes back from an address this process has served on, with another server's stamp,
 * throws and says who answered, so a stray answer can't pass for the server's own.
 *
 * Processes of one run (`bun test --parallel`) also write each server to a ledger, a file per
 * server; a wrong answer's error reads it, to name who held that address before, and who the
 * answering server is, whatever process it is in.
 */
const SERVER_HEADER = "x-test-server";
// `forwards`: a stand-in that answers some requests itself, with no stamp.
type Owner = { id: string; stopped: boolean; forwards?: true };
const serversByOrigin = new Map<string, Owner>();
let serverCount = 0;

type LedgerEntry = { id: string; origin: string; file: string; started: number; stopped?: number };
// The workers of one run share their parent; a lone `bun test` has its shell, whose runs don't mix.
const ledgerDir = join(tmpdir(), `pad-test-servers-${process.ppid}`);
const ledgerFile = (id: string) => join(ledgerDir, `${id.replace("#", "-")}.json`);

function writeLedger(entry: LedgerEntry) {
  mkdirSync(ledgerDir, { recursive: true });
  writeFileSync(ledgerFile(entry.id), JSON.stringify(entry));
}

function readLedger(): LedgerEntry[] {
  try {
    return readdirSync(ledgerDir).map(
      (name) => JSON.parse(readFileSync(join(ledgerDir, name), "utf8")) as LedgerEntry,
    );
  } catch {
    return [];
  }
}

function describeLedger(origin: string, answeredBy: string | null) {
  const entries = readLedger();
  const show = (e: LedgerEntry) =>
    `${e.id} (${e.file}, started ${new Date(e.started).toISOString()}` +
    `${e.stopped ? `, stopped ${new Date(e.stopped).toISOString()}` : ", still running"})`;
  const held = entries.filter((e) => e.origin === origin).toSorted((a, b) => a.started - b.started);
  const answerer = entries.find((e) => e.id === answeredBy);
  return [
    `held ${origin}: ${held.length ? held.map(show).join("; ") : "no server in the ledger"}`,
    `answering server: ${answerer ? `${show(answerer)} at ${answerer.origin}` : "not in the ledger"}`,
  ].join("\n");
}

const plainFetch = globalThis.fetch;
const checkedFetch = Object.assign(
  async (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
    const request = {
      method: init?.method ?? (input instanceof Request ? input.method : "GET"),
      url: input instanceof Request ? input.url : String(input),
    };
    const res = await plainFetch(input, init);
    const { origin, pathname } = new URL(request.url);
    const owner = serversByOrigin.get(origin);
    const answeredBy = res.headers.get(SERVER_HEADER);
    // Bun serves the PWA's pages itself, ahead of the router that stamps: only the API must carry it.
    const stamped = answeredBy !== null || (!owner?.forwards && pathname.startsWith("/api/"));
    if (owner && stamped && answeredBy !== owner.id) {
      const body = await res.clone().text();
      throw new Error(
        `${request.method} ${request.url} was answered by ${answeredBy ?? "a server with no stamp"}` +
          `, not by ${owner.id}, which this process ${owner.stopped ? "has stopped" : "serves there"}` +
          ` (pid ${process.pid}): ${res.status} ${body.slice(0, 300)}\n` +
          describeLedger(origin, answeredBy),
      );
    }
    return res;
  },
  plainFetch,
);
globalThis.fetch = checkedFetch;

/**
 * Says that what answers at `origin` is `server`, which it forwards to (a stand-in in front of a
 * real server, which answers some requests itself): a stamp it returns must be that server's.
 */
export function answersFor(origin: string, server: { id: string }) {
  serversByOrigin.set(origin, { id: server.id, stopped: false, forwards: true });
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
  setupToken,
  development,
  prebuilt,
  maxImportBytes,
  publicUrl,
  bucket,
  buckets = { backups: bucket, files: bucket },
  fileLimits,
  oauthRedirects,
  mcp,
  db = ":memory:",
}: {
  db?: string | undefined;
  token?: string | undefined;
  setupToken?: string | undefined;
  development?: boolean | undefined;
  prebuilt?: string | undefined;
  maxImportBytes?: number | undefined;
  publicUrl?: string | undefined;
  /** For backups and files alike; `buckets` says each on its own. */
  bucket?: Bucket | undefined;
  buckets?: Buckets | undefined;
  fileLimits?: FileLimits | undefined;
  oauthRedirects?: readonly string[] | undefined;
  /** Mount the remote MCP server on it (as src/services.ts does); `apiUrl` is where its tools call. */
  mcp?: { apiUrl?: string; oauthRedirects?: readonly string[] } | undefined;
} = {}) {
  const address = HttpServer.addressFormattedWith(Effect.succeed);
  const id = `${process.pid}#${++serverCount}`;
  const stamp = HttpRouter.middleware(
    (handler) => Effect.map(handler, (res) => HttpServerResponse.setHeader(res, SERVER_HEADER, id)),
    { global: true },
  );
  const logs: LogEntry[] = [];
  const sink = Logger.map(Logger.formatStructured, (entry) => void logs.push(entry));
  const runtime = ManagedRuntime.make(
    serverLayer({
      auth: token !== undefined,
      setupToken: setupToken === undefined ? undefined : Redacted.make(setupToken),
      development,
      prebuilt,
      maxImportBytes,
      publicUrl,
      buckets,
      fileLimits,
      oauthRedirects,
      extraRoutes: mcp
        ? Layer.merge(
            stamp,
            // They name the address they are served at. It is read from the bound server: a port
            // chosen beforehand could be given to another test's server before this one takes it.
            Layer.orDie(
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
          )
        : stamp,
    }).pipe(Layer.provideMerge(Store.layer(db)), Layer.provide(Logger.layer([sink]))),
  );
  const run = runner(runtime);
  const url = new URL(await run(address));
  if (token !== undefined) {
    const tokenHash = hashOpaqueToken(token);
    await run(
      Effect.flatMap(Store, (store) =>
        Effect.gen(function* () {
          const existing = yield* store.usePersonalToken(tokenHash);
          if (existing._tag === "Some") return;
          yield* store.createToken({
            owner_id: DEFAULT_OWNER_ID,
            name: "Test token",
            token_hash: tokenHash,
            scopes: ADMIN_SCOPES,
            author: null,
            caller: null,
            allowed_clients: [],
            expires_at: null,
            limit: null,
          });
        }),
      ),
    );
  }
  const owner = { id, stopped: false };
  serversByOrigin.set(url.origin, owner);
  const entry: LedgerEntry = {
    id,
    origin: url.origin,
    file: Bun.main.replace(`${ROOT}/`, ""),
    started: Date.now(),
  };
  writeLedger(entry);
  return {
    id,
    url,
    run,
    logs,
    stop: () => {
      owner.stopped = true;
      writeLedger({ ...entry, stopped: Date.now() });
      return runtime.dispose();
    },
  };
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
  origin?: Partial<Origin>,
) => Promise<T>;

/**
 * The API of the server at `url`, written as `by` unless a call names its author; with `token`,
 * signed with it. `origin` says what the write came through, as an agent's program does.
 */
export const apiOn =
  (url: URL, by = "human", token?: string): Api =>
  async (method, path, body, author = by, origin = {}) => {
    const init: RequestInit = {
      method,
      headers: {
        "content-type": "application/json",
        "x-pad-author": author,
        ...Object.fromEntries(
          Object.entries(origin).flatMap(([part, name]) => (name ? [[`x-pad-${part}`, name]] : [])),
        ),
        ...(token !== undefined && { authorization: `Bearer ${token}` }),
      },
    };
    if (body !== undefined) init.body = JSON.stringify(body);
    const res = await fetch(new URL(path, url), init);
    if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`);
    return res.status === 204 ? undefined : res.json();
  };

/** A bucket in memory: `objects` is what it holds, `down` makes every call fail. */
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
