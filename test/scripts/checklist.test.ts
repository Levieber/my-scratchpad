// The checklists are true (each names files and tests that exist, and no code is left out), and
// `bun run checklist` asks what a branch's files call for.
import { describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  calledFor,
  changedFiles,
  type Check,
  listed,
  partsNaming,
  printed,
  readChecklist,
  THEMES,
} from "@scripts/checklist";
import { ROOT, spawnEnv } from "@test/support";
import { Glob } from "bun";

const tracked = Bun.spawnSync(["git", "ls-files", "-z"], { cwd: ROOT })
  .stdout.toString()
  .split("\0")
  .filter(Boolean);
const all = THEMES.flatMap((theme) =>
  readChecklist(theme).check.map((check) => ({ theme, check })),
);

describe("checklists/", () => {
  test("every `when` is about a file there is", () => {
    const empty = all.flatMap(({ theme, check }) =>
      (check.when ?? [])
        .filter((when) => !tracked.some((file) => new Glob(when).match(file)))
        .map((when) => `${theme}, ${check.area}: ${when}`),
    );
    expect(empty).toEqual([]);
  });

  test("every `namedIn` is about a document there is", () => {
    const empty = all.flatMap(({ check }) =>
      (check.namedIn ?? []).filter((glob) => !tracked.some((file) => new Glob(glob).match(file))),
    );
    expect(empty).toEqual([]);
  });

  test("every test and command a check names exists", async () => {
    const { scripts } = await Bun.file(join(ROOT, "package.json")).json();
    for (const { theme, check } of all) {
      for (const file of listed(check.test))
        expect([theme, check.area, file, existsSync(join(ROOT, file))]).toEqual([
          theme,
          check.area,
          file,
          true,
        ]);
      for (const command of listed(check.run)) {
        const script = /^bun run (\S+)/.exec(command)?.[1];
        expect([command, script === undefined || script in scripts]).toEqual([command, true]);
      }
    }
  });

  test("no two checks of a list have the same area", () => {
    for (const theme of THEMES) {
      const areas = readChecklist(theme).check.map(({ area }) => area);
      expect([theme, areas]).toEqual([theme, [...new Set(areas)]]);
    }
  });

  // One wide pattern would answer for every folder, and the next one added would go unread.
  test("a security check names the kind of code it is about, never all of `src/`", () => {
    const wide = readChecklist("security")
      .check.flatMap(({ when }) => when ?? [])
      .filter((when) => when.startsWith("src/") && when.includes("**"))
      .filter((when) => {
        const named = when.split("/").filter((part) => !part.includes("*"));
        return named.every((part) => ["src", "app", "modules", "shared"].includes(part));
      });
    expect(wide).toEqual([]);
  });

  test("every file of `src/` is in a security check, or its folder says why it needs none", () => {
    const { check: checks, clear = [] } = readChecklist("security");
    const files = tracked.filter((file) => file.startsWith("src/"));
    const folders = clear.flatMap((c) => c.folders);
    const isIn = (folder: string, file: string) => new Glob(`${folder}/*`).match(file);
    const unread = files.filter(
      (file) =>
        !checks.some((check) => check.when && calledFor(check, [file])) &&
        !folders.some((folder) => isIn(folder, file)),
    );
    expect(unread).toEqual([]);
    expect(folders.filter((folder) => !files.some((file) => isIn(folder, file)))).toEqual([]);
  });
});

describe("bun run checklist", () => {
  const check = (over: Partial<Check>): Check => ({
    area: "A",
    ask: "Is it?",
    try: "Look",
    ...over,
  });

  test("a check is asked for the files it is about, and always when it names none", () => {
    const about = check({ when: ["src/*/storage/**"] });
    expect(calledFor(about, ["src/a/storage/x.ts", "docs/a.md"])).toEqual(["src/a/storage/x.ts"]);
    expect(calledFor(about, ["docs/a.md"])).toBeUndefined();
    expect(calledFor(check({}), ["docs/a.md"])).toEqual([]);
  });

  test("a document is asked about by the part that names a changed file, and by no other", () => {
    const text = [
      "# Storage",
      "Read `src/a.ts` first.",
      "## Backups",
      "Taken by `src/backups.ts`, and by nobody else (src/backups.ts).",
      "```sh",
      "# not a heading",
      "bun src/run.ts",
      "```",
      "## Restoring",
      "Not `src/backups.tsx`, nor `lib/src/backups.ts`.",
    ].join("\n");
    expect(partsNaming(text, ["src/backups.ts", "src/run.ts"])).toEqual([
      { part: "Backups", files: ["src/backups.ts", "src/run.ts"] },
    ]);
    expect(partsNaming(text, ["src/a.ts"])).toEqual([{ part: "Storage", files: ["src/a.ts"] }]);
    expect(partsNaming(text, ["src/b.ts"])).toEqual([]);
    // A link to another document, and a file at the root, say nothing that a change makes false.
    expect(
      partsNaming("See `docs/a.md` and `package.json`.", ["docs/a.md", "package.json"]),
    ).toEqual([]);
  });

  test("a question about documents says which parts to read, and why", () => {
    const text = printed([
      {
        theme: "every-change",
        check: check({ namedIn: ["docs/*.md"] }),
        files: [],
        read: [{ file: "docs/a.md", part: "Backups", files: ["src/b.ts", "src/c.ts"] }],
      },
    ]);
    expect(text).toContain(
      '- [ ] **A:** Is it?\n  - Read: `docs/a.md`, "Backups" _(`src/b.ts` and 1 more)_\n  - Try: Look.',
    );
  });

  test("the tests come first, each once, then the questions with what called for them", () => {
    const text = printed([
      { theme: "security", check: check({ test: ["a.test.ts", "b.test.ts"] }), files: ["x", "y"] },
      { theme: "screens", check: check({ test: "a.test.ts", run: "bun audit" }), files: [] },
    ]);
    expect(text).toContain("```sh\nbun test a.test.ts b.test.ts\nbun audit\n```");
    expect(text).toContain("## Security\n\n- [ ] **A:** Is it? _(`x` and 1 more)_\n  - Try: Look.");
    expect(text.indexOf("## Run first")).toBeLessThan(text.indexOf("## Security"));
  });

  const run = (...args: string[]) => {
    const ran = Bun.spawnSync(["bun", join(ROOT, "scripts/checklist.ts"), ...args], {
      cwd: ROOT,
      env: spawnEnv(),
    });
    return { code: ran.exitCode, out: ran.stdout.toString(), err: ran.stderr.toString() };
  };

  test("a branch's files are those whose code it changed, committed or not, and not what its base did since", async () => {
    const dir = mkdtempSync(join(tmpdir(), "pad-checklist-"));
    const git = (...args: string[]) => {
      const who = [
        "-c",
        "user.name=t",
        "-c",
        "user.email=t@example.com",
        "-c",
        "commit.gpgsign=false",
      ];
      expect(Bun.spawnSync(["git", ...who, ...args], { cwd: dir }).exitCode).toBe(0);
    };
    const commit = async (...files: string[]) => {
      for (const file of files) await Bun.write(join(dir, file), file);
      git("add", ".");
      git("commit", "-qm", "x");
    };
    try {
      git("init", "-qb", "main");
      await commit("kept", "removed", "edited");
      const CODE = 'export const a = "// b";\n';
      await Bun.write(join(dir, "explained.ts"), CODE);
      await Bun.write(join(dir, "changed.ts"), CODE);
      git("add", ".");
      git("commit", "-qm", "x");
      git("switch", "-qc", "branch");
      await commit("committed");
      git("switch", "-q", "main");
      await commit("of main");
      git("switch", "-q", "branch");
      git("rm", "-q", "removed");
      await Bun.write(join(dir, "edited"), "again");
      await Bun.write(join(dir, "explained.ts"), `// Why.\n${CODE}`);
      await Bun.write(join(dir, "changed.ts"), CODE.replace("// b", "// c"));
      await Bun.write(join(dir, "not added"), "");
      expect(changedFiles("main", dir)).toEqual([
        "changed.ts",
        "committed",
        "edited",
        "not added",
        "removed",
      ]);
    } finally {
      rmSync(dir, { recursive: true });
    }
  });

  test("a theme narrows what is asked, and what is asked of every change stays", () => {
    const { code, out } = run("security", "--all");
    expect(code).toBe(0);
    expect(out.match(/^## .+/gm)).toEqual(["## Run first", "## Every change", "## Security"]);
  });

  test("--all asks everything", () => {
    const { out } = run("--all");
    expect(out.match(/^- \[ \]/gm)).toHaveLength(all.length);
  });

  test("a theme there isn't is refused, naming those there are", () => {
    const { code, err } = run("speed");
    expect([code, err.trim()]).toEqual([2, `No checklist "speed": there is ${THEMES.join(", ")}.`]);
  });
});
