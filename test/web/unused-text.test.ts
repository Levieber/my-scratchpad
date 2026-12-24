// A text nothing reads would still be translated and shipped.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

import { reads, unread } from "@test/web/dictionary-reads";
import { Glob } from "bun";

import { en } from "@/shared/i18n";

const sample = { a: { used: "x", spare: "x" }, b: { one: "x", two: "x" }, c: { toString: "x" } };
const IMPORT = 'import { dictionary, t } from "@/web/lib/lang";\n';
const of = (source: string) =>
  unread({ web: sample }, reads("sample.tsx", IMPORT + source)).map((path) => path.slice(4));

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
    expect(unread({ web: sample }, reads("sample.ts", source))).toContain("web.a.used");
  });

  test("the activity words handed on are read where they arrive, not where they leave", () => {
    const words = { activity: { top: "x", spare: "x" } };
    const sent = reads(
      "sample.ts",
      `${IMPORT}name(dictionary.activity); word(dictionary, dictionary.errors.x);`,
    );
    const got = reads("shared.ts", "const name = (t) => t.top;", { t: ["activity"] });
    expect(unread(words, [...sent, ...got])).toEqual(["activity.spare"]);
  });

  test("the dictionary has none", () => {
    const files = [
      ...new Glob("src/{web,server,modules,shared,cli,mcp}/**/*.{ts,tsx}").scanSync("."),
    ];
    // The files that take the dictionary, or a part of it, as a parameter.
    const params: Record<string, Record<string, string[]>> = {
      "src/modules/activity/domain/activity.ts": { t: ["activity"], words: ["activity"] },
      "src/shared/i18n/index.ts": { t: [] },
    };
    const paths = files.flatMap((file) => reads(file, readFileSync(file, "utf8"), params[file]));
    expect(unread({ web: en.web, activity: en.activity }, paths)).toEqual([]);
  });
});
