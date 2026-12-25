// The queue of uploads against a server and a device that are both only maps: what has to hold
// whatever fails, in whatever order.
import { expect, test } from "bun:test";

import { law } from "@test/laws";
import * as fc from "fast-check";

import type { Kept, KeptFile } from "@/modules/files/ui/helpers/kept-files";
import { Uploads } from "@/modules/files/ui/helpers/uploads";

type Answer = "ok" | "offline" | "refused";

/** One device: what it keeps, what the server has, and what each send meets next. */
function device() {
  const kept = new Map<string, KeptFile>();
  const server: string[] = [];
  const answers: Answer[] = [];
  let sending = 0;
  let atOnce = 0;
  const store: Kept = {
    all: async () => [...kept.values()],
    has: async (id) => kept.has(id),
    put: async (file) => void kept.set(file.id, file),
    remove: async (id) => void kept.delete(id),
  };
  let turn: Promise<unknown> = Promise.resolve();
  /** A tab: a queue of its own over the same device. */
  const tab = () =>
    new Uploads({
      kept: store,
      send: async ({ id, name, type }) => {
        atOnce = Math.max(atOnce, ++sending);
        await Promise.resolve();
        sending--;
        const answer = answers.shift() ?? "ok";
        if (answer !== "ok") throw answer;
        server.push(id);
        return { id, name, type, url: "", bytes: 1, created_at: "" };
      },
      shows: async () => true,
      failure: (e) => (e === "offline" ? { later: true } : { later: false, reason: "No room" }),
      onSent: () => {},
      alone: (work) => {
        const next = turn.then(work);
        turn = next.catch(() => {});
        return next;
      },
    });
  return { kept, server, answers, tab, atOnce: () => atOnce };
}
const file = (id: string): KeptFile => ({
  id,
  name: `${id}.pdf`,
  type: "application/pdf",
  data: new Blob(["x"]),
  account: "a",
  at: 0,
});

law("a file is on the device until the server has it, whatever fails, and is sent once", {
  statement: "Every file added is kept or sent at every step, and in the end each was sent once",
  authority: "uploads.ts: a closed tab or a lost connection loses nothing",
  limits: "The device and the server are maps; IndexedDB and real requests are in test/e2e",
  inputs: fc.array(
    fc.record({
      tab: fc.constantFrom(0, 1),
      does: fc.constantFrom("add", "run", "load", "retry"),
      answers: fc.array(fc.constantFrom<Answer>("ok", "offline", "refused"), { maxLength: 3 }),
    }),
    { maxLength: 12 },
  ),
  check: async (steps) => {
    const on = device();
    const tabs = [on.tab(), on.tab()];
    const added: string[] = [];
    for (const { tab, does, answers } of steps) {
      const uploads = tabs[tab]!;
      on.answers.push(...answers);
      if (does === "add") {
        added.push(`f${added.length}`);
        await uploads.add(file(added.at(-1)!));
      } else if (does === "load") await uploads.load();
      // Two tabs at a time, as when the connection returns to both.
      else if (does === "run") await Promise.all(tabs.map((t) => t.run()));
      else
        await Promise.all(
          uploads.list
            .get()
            .filter(({ state }) => state === "failed")
            .map(({ id }) => uploads.retry(id)),
        );
      expect([...new Set([...on.kept.keys(), ...on.server])].toSorted()).toEqual(added.toSorted());
    }
    on.answers.length = 0;
    const next = on.tab();
    await next.load();
    await next.run();
    expect(on.server.toSorted()).toEqual(added.toSorted());
    expect(on.kept.size).toBe(0);
    expect(on.atOnce()).toBeLessThanOrEqual(1);
  },
});

test("a refusal says why and lets the next go; no connection stops the queue as it is", async () => {
  const on = device();
  const uploads = on.tab();
  await uploads.add(file("one"));
  await uploads.add(file("two"));
  await uploads.add(file("three"));
  on.answers.push("refused", "ok", "offline");
  await uploads.run();
  expect(uploads.list.get()).toMatchObject([
    { id: "one", state: "failed", reason: "No room" },
    { id: "three", state: "waiting" },
  ]);
  await uploads.retry("one");
  expect(on.server).toEqual(["two", "one", "three"]);
});

test("a file given up while it is sent is neither kept nor shown", async () => {
  const on = device();
  const uploads = on.tab();
  await uploads.add(file("one"));
  const running = uploads.run();
  await uploads.remove("one");
  await running;
  expect(uploads.list.get()).toEqual([]);
  expect(on.kept.size).toBe(0);
});

test("a file added while the queue is loaded shows once", async () => {
  const uploads = device().tab();
  await Promise.all([uploads.add(file("one")), uploads.load(), uploads.load()]);
  expect(uploads.list.get()).toHaveLength(1);
});
