import { expect, test } from "bun:test";

import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Logger from "effect/Logger";

import { job } from "@/shared/server/jobs";

/** What running `work` logs, as `[level, job, ok]`. */
const logged = async (work: Effect.Effect<unknown, unknown>) => {
  const lines: unknown[] = [];
  const sink = Logger.map(Logger.formatStructured, ({ level, annotations }) => {
    expect(Object.keys(annotations).toSorted()).toEqual(["durationMs", "job", "ok"]);
    lines.push([level, annotations["job"], annotations["ok"]]);
  });
  await Effect.runPromise(Effect.exit(work).pipe(Effect.provide(Logger.layer([sink]))));
  return lines;
};

const failed = (went: readonly boolean[]) => went.filter((ok) => !ok).length;

test("a run that went well, one that failed and one that died each log one line", async () => {
  expect(await logged(job("backup", Effect.void))).toEqual([["INFO", "backup", true]]);
  expect(await logged(job("backup", Effect.fail("down")))).toEqual([["ERROR", "backup", false]]);
  expect(await logged(job("backup", Effect.die("bug")))).toEqual([["ERROR", "backup", false]]);
});

test("a run that failed for one account among several failed", async () => {
  const run = (went: boolean[]) => logged(job("recurring", Effect.succeed(went), { failed }));
  expect(await run([true, false, true])).toEqual([["ERROR", "recurring", false]]);
  expect(await run([true, true])).toEqual([["INFO", "recurring", true]]);
});

test("a step before the run logs only its failure, and a run the server's stop cuts short nothing", async () => {
  expect(await logged(job("backup", Effect.void, { quiet: true }))).toEqual([]);
  expect(await logged(job("backup", Effect.fail("down"), { quiet: true }))).toHaveLength(1);
  const stopped = Effect.gen(function* () {
    const running = yield* Effect.forkChild(job("backup", Effect.never));
    yield* Effect.yieldNow;
    yield* Fiber.interrupt(running);
  });
  expect(await logged(stopped)).toEqual([]);
});
