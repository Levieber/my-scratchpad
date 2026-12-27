// The examples in what people and agents read, against the code: one that was copied as written and
// fails costs more than none. Links and the files an example names are in docs.test.ts, and what the
// app's documentation teaches of notes, searches and formulas is in modules/docs/server/manual.test.ts.
import { afterAll, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { scripts } from "@package";
import { padCommandsIn, padCommandsRun, unknownPadCommands } from "@test/pad-commands";
import { ROOT } from "@test/support";
import { Glob } from "bun";
import { parseSync } from "oxc-parser";

import { readToml } from "@/shared/domain/toml";
import { parseYaml } from "@/shared/server/yaml";

type Example = { at: string; language: string; code: string };

/** The code blocks of a Markdown file. One inside another is part of it, as it is when shown. */
function examplesIn(file: string, text: string): Example[] {
  const examples: Example[] = [];
  let open: { indent: number; ticks: string; language: string; line: number } | undefined;
  let code: string[] = [];
  for (const [i, line] of text.split("\n").entries()) {
    const fence = /^(\s*)(`{3,})\s*([^\s`]*)/.exec(line);
    if (!open && fence) {
      open = { indent: fence[1]!.length, ticks: fence[2]!, language: fence[3]!, line: i + 1 };
      code = [];
    } else if (open && fence?.[2] === open.ticks && !fence[3]) {
      const { language } = open;
      examples.push({ at: `${file}:${open.line}`, language, code: code.join("\n") });
      open = undefined;
    } else if (open) code.push(line.slice(0, open.indent).trim() ? line : line.slice(open.indent));
  }
  return examples;
}

const files = [
  "*.md",
  "docs/*.md",
  "contracts/*.md",
  ".agents/skills/**/*.md",
  "integrations/agents/**/*.md",
  "src/modules/docs/server/**/*.md",
]
  .flatMap((glob) => [...new Glob(glob).scanSync({ cwd: ROOT, dot: true })])
  .filter((file) => file !== "CHANGELOG.md")
  .toSorted()
  .map((file) => ({ file, text: readFileSync(join(ROOT, file), "utf8").replaceAll("\r\n", "\n") }));
const examples = files.flatMap(({ file, text }) => examplesIn(file, text));
const inLanguage = (...languages: string[]) =>
  examples.filter(({ language }) => languages.includes(language));

/** What went wrong in each of `some`, by where it is. `check` answers null, or says what is wrong. */
const wrongIn = (some: readonly Example[], check: (code: string) => string | null | undefined) =>
  some.flatMap(({ at, code }) => {
    const wrong = check(code);
    return wrong ? [`${at}: ${wrong}`] : [];
  });

/** A placeholder is a word to the shell, which would read `<file>` as "from a file called…". */
const filled = (script: string) => script.replace(/<\w(?:[^<>\n]*[^<>\s])?>/g, "placeholder");

test("every command example is one a shell can read", () => {
  const scriptsShown = inLanguage("sh", "bash");
  expect(scriptsShown.length).toBeGreaterThan(0);
  const wrong = wrongIn(scriptsShown, (code) => {
    const read = Bun.spawnSync(["bash", "-n"], { stdin: Buffer.from(filled(code)) });
    return read.exitCode === 0 ? null : read.stderr.toString().trim();
  });
  expect(wrong).toEqual([]);
});

test("every `bun run` in a text or an example is a script there is", () => {
  const wrong = files.flatMap(({ file, text }) =>
    text
      .split("\n")
      .flatMap((line, i) =>
        [...line.matchAll(/\bbun run (?:--[\w-]+ )*([a-z][\w:-]*)(?![\w:./*-])/g)]
          .filter(([, name]) => !Object.hasOwn(scripts, name!))
          .map(([, name]) => `${file}:${i + 1}: bun run ${name}`),
      ),
  );
  expect(wrong).toEqual([]);
});

test("every `pad` command in a text or an example is one there is, with its flags", () => {
  const named = files.flatMap(({ file, text }) =>
    unknownPadCommands(padCommandsIn(text)).map((command) => `${file}: ${command}`),
  );
  const run = wrongIn(inLanguage("sh", "bash"), (code) =>
    unknownPadCommands(padCommandsRun(code)).join(", "),
  );
  expect([...named, ...run]).toEqual([]);
});

test("every JSON, TOML and YAML example can be read", () => {
  const reads: Record<string, (code: string) => unknown> = {
    json: JSON.parse,
    toml: readToml,
    yaml: parseYaml,
  };
  const wrong = Object.entries(reads).flatMap(([language, read]) =>
    wrongIn(inLanguage(language), (code) => {
      try {
        read(code);
        return null;
      } catch (error) {
        return String(error);
      }
    }),
  );
  expect(wrong).toEqual([]);
});

/** The wrong code and the right code of a pair, which declare the same names. */
const halves = (code: string) => code.split(/^(?=\/\/ (?:Wrong|Right)\b)/m).filter((h) => h.trim());

test("every TypeScript example, wrong and right alike, is code that can be parsed", () => {
  const wrong = wrongIn(inLanguage("ts", "tsx"), (code) => {
    const parses = (source: string) => parseSync("example.tsx", source).errors[0]?.message;
    return halves(code)
      .map((half) => {
        const asWritten = parses(half);
        // A piece of a function has a `return` or a `yield` of its own.
        return asWritten && parses(`function* piece() {\n${half}\n}`) && asWritten;
      })
      .find(Boolean);
  });
  expect(wrong).toEqual([]);
});

/** Where a path of ours leads, or null when nothing is there (docs.test.ts says so). */
const sourceOf = (from: string) => {
  const path = from
    .replace(/^@\//, "src/")
    .replace(/^@(?=(?:test|scripts|integrations)\/)/, "")
    .replace(/^\.\//, "");
  return [path, `${path}.ts`, `${path}.tsx`].map((p) => join(ROOT, p)).find(isFile) ?? null;
};
const isFile = (path: string) => /\.tsx?$/.test(path) && existsSync(path);

test("every name an example imports from this repository is one its file exports", () => {
  const imports =
    /import (?:type )?\{([^}]*)\} from "((?:@(?:test|scripts|integrations)?\/|\.\/)[^"]+)"/g;
  let looked = 0;
  const wrong = wrongIn(examples, (code) => {
    const missing = [...code.matchAll(imports)].flatMap(([, names, from]) => {
      const source = sourceOf(from!);
      if (!source) return [];
      looked++;
      const { staticExports } = parseSync(source, readFileSync(source, "utf8")).module;
      const exported = new Set(
        staticExports.flatMap(({ entries }) => entries.map((e) => e.exportName.name)),
      );
      return names!
        .split(",")
        .map((name) =>
          name
            .replace(/^\s*type\s/, "")
            .split(" as ")[0]!
            .trim(),
        )
        .filter((name) => name && !exported.has(name))
        .map((name) => `${from} doesn't export ${name}`);
    });
    return missing.join(", ");
  });
  expect(wrong).toEqual([]);
  expect(looked).toBeGreaterThan(0);
});

/** Whole files to write from an example, each by what only it has, and the type its reader expects. */
const WHOLE = [
  { has: /^\s*clips:/m, type: "VideoScenario", from: "@scripts/videos" },
  { has: /^\s*shots:/m, type: "Scenario", from: "@scripts/screenshots" },
];

const checked = mkdtempSync(join(tmpdir(), "pad-examples-"));
afterAll(() => rmSync(checked, { recursive: true, force: true }));

test("an example that is a whole file has the types of what reads it", () => {
  const whole = inLanguage("ts", "tsx").flatMap(({ at, code }) => {
    const kind = code.startsWith("export default {") && WHOLE.find(({ has }) => has.test(code));
    return kind ? [{ at, code, kind }] : [];
  });
  expect(whole.length).toBeGreaterThan(0);
  for (const [i, { code, kind }] of whole.entries())
    writeFileSync(
      join(checked, `example-${i}.ts`),
      `import type { ${kind.type} } from "${kind.from}";\n` +
        `const example: ${kind.type}<any> = ${code.slice("export default ".length)}\nexport default example;\n`,
    );
  const { compilerOptions } = JSON.parse(readFileSync(join(ROOT, "tsconfig.json"), "utf8")) as {
    compilerOptions: { paths: Record<string, string[]> };
  };
  const paths = Object.fromEntries(
    Object.entries(compilerOptions.paths).map(([name, to]) => [name, to.map((p) => join(ROOT, p))]),
  );
  writeFileSync(
    join(checked, "tsconfig.json"),
    JSON.stringify({
      extends: join(ROOT, "tsconfig.json"),
      compilerOptions: { paths, typeRoots: [join(ROOT, "node_modules/@types")] },
      include: ["*.ts"],
    }),
  );
  const names = whole.map((_, i) => join(checked, `example-${i}.ts`));
  const run = Bun.spawnSync(
    [
      process.execPath,
      "check",
      "--no-script",
      "--no-follow-imports",
      "--no-pretty",
      "-p",
      checked,
      ...names,
    ],
    { cwd: ROOT },
  );
  const code = run.exitCode;
  // Each file is named after its place in the list: say where the example is instead.
  const said = `${run.stdout.toString()}${run.stderr.toString()}`.replace(
    /\S*example-(\d+)\.ts/g,
    (_, i) => whole[Number(i)]!.at,
  );
  expect({ code, said: code === 0 ? "" : said }).toEqual({ code: 0, said: "" });
}, 30_000);
