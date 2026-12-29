#!/usr/bin/env bun
// What to check by judgement in a change, from the files it touches (checklists/):
//
//   bun run checklist [<theme>...] [--base=<branch>]   what this branch and the working tree change
//   bun run checklist [<theme>...] --all               every check there is
//
// It prints the commands to run, then each question to answer, as Markdown to paste into the pull
// request. `--base` is what the branch is compared with, `origin/main` unless it is on top of another.
//
// The fields of a check: `area`, what it is about; `when`, the files it is about, always asked without
// it; `namedIn`, the documents it is about, asked when a part of one names a file that changed;
// `ask`, the question; `try`, how to find out and what a good answer is; `fix`, what usually puts
// it right; `test`, the tests that hold it; `run`, another command that helps.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";

import { readData, REPOSITORY, Text } from "@scripts/data-file";
import { Glob } from "bun";
import * as Schema from "effect/Schema";
import { parseSync } from "oxc-parser";

const Texts = Schema.NonEmptyArray(Text);
const OneOrMore = Schema.Union([Text, Texts]);
const Check = Schema.Struct({
  area: Text,
  when: Schema.optionalKey(Texts),
  namedIn: Schema.optionalKey(Texts),
  ask: Text,
  try: Text,
  fix: Schema.optionalKey(Text),
  test: Schema.optionalKey(OneOrMore),
  run: Schema.optionalKey(OneOrMore),
});
export type Check = typeof Check.Type;
const Checklist = Schema.Struct({
  check: Schema.NonEmptyArray(Check),
  /** Folders with nothing to check, and why. */
  clear: Schema.optionalKey(Schema.Array(Schema.Struct({ folders: Texts, because: Text }))),
});

/** Asked first, and with any theme. */
const EVERY = "every-change";
export const THEMES = [EVERY, "security", "performance", "screens"] as const;
export type Theme = (typeof THEMES)[number];

export const readChecklist = (theme: Theme) => readData(`checklists/${theme}.toml`, Checklist);

export const listed = (value: string | readonly string[] | undefined) =>
  value === undefined ? [] : typeof value === "string" ? [value] : [...value];

/** The files of `changed` that `check` is about; undefined when it isn't about any of them. */
export function calledFor(check: Check, changed: readonly string[]): string[] | undefined {
  if (!check.when) return [];
  const globs = check.when.map((when) => new Glob(when));
  const files = changed.filter((file) => globs.some((glob) => glob.match(file)));
  return files.length ? files : undefined;
}

/**
 * The parts of a document, by their headings, that name any of `changed`, each with those it names.
 * Another document isn't one, since a link says nothing of what is in it. Nor is a file at the root,
 * such as `package.json`, which nearly every change touches for a reason of its own.
 */
export function partsNaming(document: string, changed: readonly string[]) {
  const parts: { part: string; files: string[] }[] = [];
  let fenced = false;
  for (const line of document.split("\n")) {
    if (/^\s*```/.test(line)) fenced = !fenced;
    const heading = fenced ? undefined : /^#+ (.+)$/.exec(line)?.[1];
    if (heading !== undefined || !parts.length) parts.push({ part: heading ?? "", files: [] });
    const { files } = parts.at(-1)!;
    for (const [path] of line.matchAll(/[\w.@-]+(?:\/[\w.@-]+)+\.\w+/g))
      if (!path.endsWith(".md") && changed.includes(path) && !files.includes(path))
        files.push(path);
  }
  return parts.filter(({ files }) => files.length);
}

type Read = { file: string; part: string; files: string[] };
type Asked = { theme: Theme; check: Check; files: string[]; read?: Read[] };

/** What `check` is asked with for `changed`; undefined when it isn't about any of it. */
function askedWith(
  check: Check,
  changed: readonly string[],
): Pick<Asked, "files" | "read"> | undefined {
  if (!check.namedIn) {
    const files = calledFor(check, changed);
    return files && { files };
  }
  const read = check.namedIn
    .flatMap((glob) => [...new Glob(glob).scanSync({ cwd: REPOSITORY })].toSorted())
    .flatMap((file) =>
      partsNaming(readFileSync(join(REPOSITORY, file), "utf8"), changed).map((part) => ({
        file,
        ...part,
      })),
    );
  return read.length ? { files: [], read } : undefined;
}

const why = ([first, ...others]: readonly string[]) =>
  first === undefined
    ? ""
    : ` _(\`${first}\`${others.length ? ` and ${others.length} more` : ""})_`;

function item({ check, files, read = [] }: Asked) {
  const lines = [
    `- [ ] **${check.area}:** ${check.ask}${why(files)}`,
    ...read.map(({ file, part, files: named }) => `  - Read: \`${file}\`, "${part}"${why(named)}`),
    `  - Try: ${check.try}.`,
  ];
  if (check.fix) lines.push(`  - Usual fix: ${check.fix}.`);
  return lines.join("\n");
}

/** The checks as Markdown: what to run once, then the questions by theme. */
export function printed(asked: readonly Asked[]): string {
  const tests = new Set(asked.flatMap(({ check }) => listed(check.test)));
  const commands = new Set(asked.flatMap(({ check }) => listed(check.run)));
  const run = [...(tests.size ? [`bun test ${[...tests].join(" ")}`] : []), ...commands];
  const sections = THEMES.flatMap((theme) => {
    const items = asked.filter((a) => a.theme === theme).map(item);
    const title = theme[0]!.toUpperCase() + theme.slice(1).replaceAll("-", " ");
    return items.length ? [`## ${title}\n\n${items.join("\n")}`] : [];
  });
  return [
    ...(run.length ? [`## Run first\n\n\`\`\`sh\n${run.join("\n")}\n\`\`\``] : []),
    ...sections,
    "Answer each one: how it was checked, or why it doesn't apply. The list is where to start: name what this change opens, costs or shows that no question above asks about.",
  ].join("\n\n");
}

function git(cwd: string, ...args: string[]) {
  const run = Bun.spawnSync(["git", ...args], { cwd });
  if (run.exitCode !== 0) throw new Error(`git ${args.join(" ")}: ${run.stderr.toString().trim()}`);
  return run.stdout.toString();
}

/** What `source` does, without its comments and layout; undefined for what isn't code, or not yet. */
function codeOf(file: string, source: string) {
  if (!/\.(?:[cm]?[jt]s|[jt]sx)$/.test(file)) return undefined;
  const { program, errors } = parseSync(file, source);
  if (errors.length) return undefined;
  return JSON.stringify(program.body, (key, value: unknown) =>
    key === "start" || key === "end" ? undefined : typeof value === "bigint" ? `${value}n` : value,
  );
}

/**
 * What the branch changed since it left `base`, with what isn't committed, or added to git, yet. A
 * file where only comments or layout changed does what it did, so it isn't one.
 */
export function changedFiles(base: string, cwd = REPOSITORY): string[] {
  const since = git(cwd, "merge-base", base, "HEAD").trim();
  const names = (...args: string[]) =>
    git(cwd, ...args, "-z")
      .split("\0")
      .filter(Boolean);
  const diff = (kind: string) =>
    names("diff", "--name-only", "--no-renames", `--diff-filter=${kind}`, since);
  const edited = diff("M").filter((file) => {
    const before = codeOf(file, git(cwd, "show", `${since}:${file}`));
    return before === undefined || before !== codeOf(file, readFileSync(join(cwd, file), "utf8"));
  });
  const added = names("ls-files", "--others", "--exclude-standard");
  return [...new Set([...edited, ...diff("m"), ...added])].toSorted();
}

function main(args: string[]) {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: { all: { type: "boolean" }, base: { type: "string", default: "origin/main" } },
  });
  const unknown = positionals.find((name) => !(THEMES as readonly string[]).includes(name));
  if (unknown !== undefined)
    throw new Error(`No checklist "${unknown}": there is ${THEMES.join(", ")}.`);
  const themes = THEMES.filter(
    (theme) => theme === EVERY || !positionals.length || positionals.includes(theme),
  );
  const changed = values.all ? undefined : changedFiles(values.base);
  if (changed?.length === 0) return `Nothing but comments, if that, changed since ${values.base}.`;
  return printed(
    themes.flatMap((theme) =>
      readChecklist(theme).check.flatMap((check) => {
        const asked = changed ? askedWith(check, changed) : { files: [] };
        return asked ? [{ theme, check, ...asked }] : [];
      }),
    ),
  );
}

if (import.meta.main) {
  try {
    console.log(main(process.argv.slice(2)));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(2);
  }
}
