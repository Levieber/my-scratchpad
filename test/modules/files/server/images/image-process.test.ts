// However a conversion ends, its process ends too: that is what gives back the memory it took.
import { afterEach, expect, test } from "bun:test";

import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";

import { ConversionFailed, convertImage } from "@/modules/files/server/images/image-process";
import { ImageRefused } from "@/modules/files/server/images/refusal";

const GIF = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64");
/** A decoder that never answers. */
const STUCK = [process.execPath, "-e", "await Bun.sleep(600_000)"];

/** This test's child processes, but for the `ps` that lists them and those already ended. */
const children = () =>
  Bun.spawnSync(["ps", "-A", "-o", "ppid=,stat=,args="])
    .stdout.toString()
    .split("\n")
    .map((line) => line.trim().split(/\s+/))
    .filter(
      ([parent, state, program]) =>
        parent === String(process.pid) && !state?.startsWith("Z") && program !== "ps",
    ).length;

const until = async (count: number) => {
  for (let i = 0; i < 200 && children() !== count; i++) await Bun.sleep(20);
  return children();
};

afterEach(async () => expect(await until(0)).toBe(0));

test("one converted", async () => {
  expect((await Effect.runPromise(convertImage(GIF))).type).toBe("image/webp");
});

test("one refused", async () => {
  const error = await Effect.runPromise(Effect.flip(convertImage(Buffer.from("no image"))));
  expect(error).toBeInstanceOf(ImageRefused);
});

test("one stuck, stopped when its time is up", async () => {
  const converting = convertImage(GIF, { program: STUCK, timeout: 200 });
  expect(await Effect.runPromise(Effect.flip(converting))).toBeInstanceOf(ConversionFailed);
});

test("one whose sender left, and the next waits until then", async () => {
  const stuck = Effect.runFork(convertImage(GIF, { program: STUCK, timeout: 600_000 }));
  expect(await until(1)).toBe(1);
  const next = Effect.runFork(convertImage(GIF));
  await Bun.sleep(100);
  expect(children()).toBe(1);
  await Effect.runPromise(Fiber.interrupt(stuck));
  expect(Exit.isSuccess(await Effect.runPromise(Fiber.await(next)))).toBe(true);
});
