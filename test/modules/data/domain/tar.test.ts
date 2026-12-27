// The tars an export is: read back whole, by this code and by the system's own.
import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { law } from "@test/laws";
import * as fc from "fast-check";

import { DamagedFile, isTar, readTar, type TarEntry, tarOf } from "@/modules/data/domain/tar";

const dir = mkdtempSync(join(tmpdir(), "pad-tar-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const AT = new Date("2026-12-01T10:00:00.000Z");
const pack = async (entries: readonly (readonly [string, Uint8Array])[]) => {
  async function* all(): AsyncGenerator<TarEntry> {
    for (const [name, data] of entries) yield { name, data: new Blob([new Uint8Array(data)]) };
  }
  return new Blob(await Array.fromAsync(tarOf(all(), AT)));
};
const unpack = async (tar: Blob) =>
  Promise.all([...(await readTar(tar))].map(async ([name, data]) => [name, await data.bytes()]));

law("a tar", {
  statement: "Every file put in one is read back with its name and bytes, in order.",
  authority: "contracts/export-format.md; POSIX.1-1988 ustar",
  limits: "Names of an export's own form; sizes around the format's 512-byte blocks.",
  inputs: fc.uniqueArray(
    fc.tuple(
      fc.stringMatching(/^files\/[A-Za-z0-9_-]{8,64}\.[a-z]{2,4}$/),
      fc
        .tuple(fc.constantFrom(0, 1, 511, 512, 513, 1024), fc.nat(255))
        .map(([size, byte]) => new Uint8Array(size).fill(byte)),
    ),
    { selector: ([name]) => name, maxLength: 5 },
  ),
  check: async (entries) => {
    const tar = await pack(entries);
    expect(await unpack(tar)).toEqual(entries.map(([name, data]) => [name, data]));
  },
});

describe("beside the system's tar", () => {
  const files = [
    ["pad-export.json", new TextEncoder().encode("{}")],
    ["files/file-0001.txt", new Uint8Array(700).fill(65)],
  ] as const;
  const tar = (...args: string[]) => {
    const { exitCode, stderr } = Bun.spawnSync(["tar", ...args]);
    expect([stderr.toString(), exitCode]).toEqual(["", 0]);
  };

  test("it opens ours, and we read what it packs again, however it writes the names", async () => {
    const ours = join(dir, "ours.tar");
    await Bun.write(ours, await pack(files));
    const out = join(dir, "out");
    mkdirSync(out);
    tar("-xf", ours, "-C", out);
    expect(await Bun.file(join(out, "files/file-0001.txt")).bytes()).toEqual(files[1][1]);

    const theirs = join(dir, "theirs.tar");
    tar("-cf", theirs, "-C", out, ".");
    const read = await readTar(Bun.file(theirs));
    expect([...read.keys()].toSorted()).toEqual(files.map(([name]) => name).toSorted());
  });
});

test("one cut short anywhere, or changed, is damaged; other files aren't tars", async () => {
  const whole = await pack([["files/file-0001.txt", new Uint8Array(700).fill(65)]]);
  for (const size of [300, 512, 900, 1536])
    await expect(readTar(whole.slice(0, size))).rejects.toBeInstanceOf(DamagedFile);
  const changed = new Uint8Array(await whole.arrayBuffer());
  changed[3]! ^= 1;
  await expect(readTar(new Blob([changed]))).rejects.toBeInstanceOf(DamagedFile);
  expect(await isTar(whole)).toBe(true);
  expect(await isTar(new Blob(['{"format":"pad-export"}']))).toBe(false);
});
