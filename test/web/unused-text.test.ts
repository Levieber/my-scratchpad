// A text nothing reads would still be translated and shipped.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

import { reads, unread } from "@test/web/dictionary-reads";
import { Glob } from "bun";

import { en } from "@/shared/i18n";

const sample = { a: { used: "x", spare: "x" }, b: { one: "x", two: "x" }, c: { toString: "x" } };
const IMPORT = 'import { dictionary, t } from "@/web/lib/lang";\n';
const of = (source: string) => unread(sample, reads("sample.tsx", IMPORT + source));

describe("the PWA's unused texts", () => {
  test("a text nothing reads is found", () => {
    expect(of("t.a.used; other.a.spare; const x = { spare: 1 };")).toEqual([
      "a.spare",
      "b.one",
      "b.two",
      "c.toString",
    ]);
  });

  test("a section read as a whole, or by a worked-out key, counts all of it", () => {
    expect(of("show(t.a); t.b[key]; dictionary.web.c.toString;")).toEqual([]);
  });

  test("a local of the same name reads nothing", () => {
    expect(of("list.map((t) => show(t)); t.a.used;")).toContain("a.spare");
  });

  test("a `t` that isn't the dictionary's reads nothing", () => {
    const source = "const t = token.get(); send(t); export const u = dictionary.web;";
    expect(unread(sample, reads("sample.ts", source))).toContain("a.used");
  });

  test("the dictionary has none", () => {
    const paths = [...new Glob("src/web/**/*.{ts,tsx}").scanSync(".")].flatMap((file) =>
      reads(file, readFileSync(file, "utf8")),
    );
    expect(unread(en.web, paths)).toEqual([]);
  });
});
