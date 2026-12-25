// Moving a file while requests fail, before they reach the server and after: against a real server,
// since what may be asked twice is its answer to give.
import { afterEach, describe, expect, test } from "bun:test";

import { law } from "@test/laws";
import { memoryBucket, type TestServer, testServer } from "@test/support";
import * as fc from "fast-check";

import { PART_BYTES } from "@/modules/files/domain/files";
import { type Failure, isPassing, persist, sendFile, type Wire } from "@/modules/files/domain/send";

const servers: TestServer[] = [];
afterEach(async () => {
  await Promise.all(servers.splice(0).map((s) => s.stop()));
});

const FILE = new Uint8Array(PART_BYTES * 2 + 100).map((_, i) => (i * 7 + (i >> 12)) % 251);
const NO_WAIT = [0, 0, 0, 0];
type Fault = "ok" | "unsent" | "unanswered" | "gateway";
const failureOf = (e: unknown) => e as Failure;

/** A server that lasts for many files: starting one for each would take most of the test's time. */
async function start() {
  const { bucket, objects } = memoryBucket();
  const server = await testServer({ bucket });
  servers.push(server);
  return { objects, server };
}
let sentBefore = 0;

/** Sends one file, each request meeting the next fault; after the last, all go well. */
async function boot(faults: Fault[] = [], on = start()) {
  const { objects, server } = await on;
  const file = `file-${String(++sentBefore).padStart(4, "0")}`;
  let sent = 0;
  const ask = async (method: string, path: string, body?: BodyInit, type?: string) => {
    const fault = faults.shift() ?? "ok";
    if (fault === "unsent") throw { status: 0 };
    if (body instanceof Blob) sent += body.size;
    const res = await fetch(new URL(`/api/files${path}`, server.url), {
      method,
      ...(body !== undefined && { body }),
      ...(type && { headers: { "content-type": type } }),
    });
    const data = await res.json();
    if (fault === "unanswered") throw { status: 0 };
    if (fault === "gateway") throw { status: 502 };
    if (!res.ok) throw { status: res.status, code: data.error };
    return data;
  };
  const wire: Wire = {
    whole: (id, name, data) => ask("POST", `?id=${id}&name=${name}`, data),
    start: (upload) => ask("POST", "/uploads", JSON.stringify(upload), "application/json"),
    part: (id, part, data) => ask("PUT", `/uploads/${id}/parts/${part}`, data),
    complete: (id) => ask("POST", `/uploads/${id}/complete`),
    failureOf,
  };
  const send = (bytes: Uint8Array<ArrayBuffer> = FILE) =>
    sendFile({ id: file, name: "a.txt", data: new Blob([bytes]) }, wire, NO_WAIT);
  const kept = async () => {
    const res = await fetch(new URL(`/api/files/${file}`, server.url));
    return res.ok ? new Uint8Array(await res.arrayBuffer()) : undefined;
  };
  return { file, send, kept, wire, objects, server, sent: () => sent };
}

const fault = fc.constantFrom<Fault>("ok", "ok", "unsent", "unanswered", "gateway");

let shared: ReturnType<typeof start> | undefined;

law<Fault[], void, "clean" | "retried" | "gave-up">("files: sending one while requests fail", {
  statement:
    "Whatever requests fail, before the server has them or after, sending ends with the file whole or with a failure in passing; sent again on a good connection it is then whole, and never two files.",
  authority: "src/modules/files/domain/send.ts",
  limits:
    "Failures are made in the client; a connection cut half way through a body is transfer.test.ts's.",
  inputs: fc.array(fault, { maxLength: 16 }),
  states: ["clean", "retried", "gave-up"],
  constructed: [
    { name: "nothing fails", enters: ["clean"], input: [] },
    {
      name: "every answer is lost once",
      enters: ["retried"],
      input: ["unanswered", "ok", "gateway", "ok", "unsent"],
    },
    {
      name: "the connection doesn't come back",
      enters: ["gave-up"],
      input: ["ok", ...Array<Fault>(5).fill("unsent")],
    },
  ],
  runs: 15,
  check: async (faults, reach) => {
    const failed = faults.some((f) => f !== "ok");
    if (!servers.length) shared = start();
    const { file, send, kept, server } = await boot([...faults], shared);
    const first = await send().catch((e: Failure) => e);
    if ("url" in first) reach(failed ? "retried" : "clean");
    else {
      reach("gave-up");
      expect(isPassing(first)).toBe(true);
      for (let again = 0; again < 4 && !(await kept()); again++) await send().catch(() => {});
    }
    expect(Buffer.compare((await kept())!, FILE)).toBe(0);
    const { files } = await (await fetch(new URL("/api/files", server.url))).json();
    expect(files.filter((f: { id: string }) => f.id === file)).toHaveLength(1);
  },
});

describe("sending a file", () => {
  test("one no larger than a part goes in one request, and is tried again too", async () => {
    const { send, kept, wire } = await boot(["unsent", "unanswered"]);
    wire.start = () => Promise.reject(new Error("in parts"));
    await send(FILE.slice(0, PART_BYTES));
    expect(await kept()).toHaveLength(PART_BYTES);
  });

  test("a part whose request fails is all that is sent again", async () => {
    const { send, sent } = await boot(["ok", "ok", "unanswered"]);
    await send();
    expect(sent()).toBe(FILE.length + PART_BYTES);
  });

  test("sent again after giving up, it goes on from the parts that arrived", async () => {
    const { send, sent } = await boot(["ok", "ok", "ok", ...Array<Fault>(5).fill("unsent")]);
    await expect(send()).rejects.toMatchObject({ status: 0 });
    expect(sent()).toBe(PART_BYTES * 2);
    await send();
    expect(sent()).toBe(FILE.length);
  });

  test("a part the server lost is sent again, rather than failing the file", async () => {
    const { file, send, kept, wire, objects } = await boot();
    const { complete } = wire;
    let lost = false;
    wire.complete = (id, within) => {
      if (!lost) objects.delete(`uploads/owner/${file}/1`);
      lost = true;
      return complete(id, within);
    };
    await send();
    expect(await kept()).toHaveLength(FILE.length);
  });

  test("a refusal is told at once", async () => {
    const { wire } = await boot();
    let asked = 0;
    wire.start = () => {
      asked++;
      return Promise.reject({ status: 409, code: "fileQuotaReached" });
    };
    const file = { id: "file-0001", name: "a.txt", data: new Blob([FILE]) };
    await expect(sendFile(file, wire, NO_WAIT)).rejects.toMatchObject({ code: "fileQuotaReached" });
    expect(asked).toBe(1);
  });
});

test("each failure gives the next requests longer, up to two minutes, which a slow connection needs", async () => {
  const persistently = persist(failureOf, NO_WAIT);
  const limits: number[] = [];
  const failing = (times: number) => (within: number) => {
    limits.push(within / 1000);
    return times-- > 0 ? Promise.reject({ status: 0 }) : Promise.resolve();
  };
  await persistently(failing(3));
  await persistently(failing(0));
  expect(limits).toEqual([30, 60, 120, 120, 120]);
});
