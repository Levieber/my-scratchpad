// An answer that stops coming: the browser would wait for good, and the person with it.
import { afterEach, expect, jest, test } from "bun:test";

import { readBody } from "@/app/ui/helpers/read-body";
import { Offline, TimedOut } from "@/shared/ui/helpers/api-error";

afterEach(() => void jest.useRealTimers());

const flush = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};
const answer = () => {
  let out!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({ start: (c) => void (out = c) });
  const read = readBody(new Response(body)).then(
    (blob) => blob.size,
    (e: unknown) => e,
  );
  return { out, read };
};

test("a slow answer is read to its end, however long it takes", async () => {
  jest.useFakeTimers();
  const { out, read } = answer();
  for (let i = 0; i < 5; i++) {
    jest.advanceTimersByTime(29_000);
    out.enqueue(new Uint8Array(10));
    await flush();
  }
  out.close();
  expect(await read).toBe(50);
});

test("one that is silent for half a minute is given up, and one cut is a lost connection", async () => {
  jest.useFakeTimers();
  const { out, read } = answer();
  out.enqueue(new Uint8Array(10));
  await flush();
  jest.advanceTimersByTime(30_000);
  expect(await read).toBeInstanceOf(TimedOut);
  const cut = answer();
  cut.out.error(new TypeError("network error"));
  expect(await cut.read).toBeInstanceOf(Offline);
});

test("one that a sleeping device held for long is told apart from a server gone silent", async () => {
  jest.useFakeTimers();
  const { out, read } = answer();
  out.enqueue(new Uint8Array(10));
  await flush();
  jest.setSystemTime(Date.now() + 10 * 60_000);
  jest.advanceTimersByTime(30_000);
  expect(await read).toMatchObject({ slept: true });
  const silent = answer();
  await flush();
  jest.advanceTimersByTime(30_000);
  expect(await silent.read).toMatchObject({ slept: false });
});
