import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { padCommand } from "@/cli/program";

const dir = mkdtempSync(join(tmpdir(), "pad-program-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("the command that starts this pad again", () => {
  const exe = join(dir, "pad-v1");
  writeFileSync(exe, "");

  test("the PATH's link to this program, which outlives its version", () => {
    const link = join(dir, "pad");
    symlinkSync(exe, link);
    expect(padCommand(exe, link)).toEqual([link]);
  });

  test("the program itself when the PATH has none, or another", () => {
    const other = join(dir, "other");
    writeFileSync(other, "");
    for (const found of [null, other, join(dir, "gone")])
      expect(padCommand(exe, found)).toEqual([exe]);
  });

  test("Bun and the source when that is what runs", () => {
    expect(padCommand("/opt/bun")).toEqual(["/opt/bun", Bun.main]);
    expect(padCommand("C:\\bun\\bun.exe".replaceAll("\\", "/"))[1]).toBe(Bun.main);
  });
});
