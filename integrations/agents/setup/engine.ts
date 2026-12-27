// Installs and removes one agent's wiring (integrations/agents/adapters/) under a HOME: its files edited through
// formats.ts, its skill linked or written, its MCP command run; and says how that wiring stands.
import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  rmdirSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";

import type { Adapter, Context } from "./adapter";
import { type Entry, type Format, markdownBlock, Refused, type State } from "./formats";

type File = { path: string; format: Format<never>; ops: never[] };

const instructionsOf = (adapter: Adapter, ctx: Context) =>
  markdownBlock(adapter.instructions(ctx), ctx.instructions);

/** The files the adapter edits, each once, with every edit it makes there. */
export const filesOf = (adapter: Adapter, ctx: Context): File[] => {
  const files = new Map<string, File>();
  const edits = [
    ...(adapter.mcpCommand ? [] : [adapter.mcp(ctx)]),
    ...(adapter.edits?.(ctx) ?? []),
    instructionsOf(adapter, ctx),
  ];
  for (const { path, format, op } of edits) {
    const file = files.get(path) ?? { path, format, ops: [] };
    file.ops.push(op as never);
    files.set(path, file);
  }
  return [...files.values()];
};

export const skillOf = (adapter: Adapter, ctx: Context) => join(adapter.skills(ctx), "scratchpad");

const BACKUP = ".bak-scratchpad";
const read = (path: string) => (existsSync(path) ? readFileSync(path, "utf8") : undefined);

// Backed up before the first change, and kept while the file holds anything of ours, so the copy
// is what the person had. Uninstalling puts it back when nothing changed since: byte for byte.
const plan = ({ path, format, ops }: File, install: boolean) => {
  const current = read(path);
  const backup = path + BACKUP;
  if (install) {
    const next = format.add(current, ops);
    return () => {
      if (next === current) return;
      if (current !== undefined && (!existsSync(backup) || !format.has(current, ops)))
        copyFileSync(path, backup);
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, next);
    };
  }
  if (current === undefined || !format.has(current, ops)) return undefined;
  const before = read(backup);
  const next =
    before !== undefined && !format.has(before, ops) && format.add(before, ops) === current
      ? before
      : format.remove(current, ops);
  // An empty file the person had is put back as it was; one left empty by us goes.
  return () => (next === "" && before !== "" ? rmSync(path) : writeFileSync(path, next));
};

// Every file is planned before any is written, so one that refuses leaves the others alone. On
// uninstall a file we can't read (JSON with comments) can't hold what we wrote, which always
// parses, so it is left alone rather than failing for an agent that was never set up.
const planAll = (adapter: Adapter, ctx: Context, install: boolean) =>
  filesOf(adapter, ctx).map((file) => {
    try {
      return plan(file, install);
    } catch (e) {
      if (!(e instanceof Refused)) throw e;
      if (!install) return undefined;
      throw new Refused(
        `${file.path} ${e.message}: add the scratchpad there by hand (\`pad docs show connect-an-agent\` says what it needs)`,
      );
    }
  });

// ── The skill ────────────────────────────────────────────────────────────────────────────────────

/** Says a skill file is ours, after the front matter, which has to come first. */
const SKILL_MARK =
  "<!-- scratchpad:skill: written by `pad agent add`, which replaces this file and nothing else in its folder. -->";

/** The skill as it is written: its text with the marker. */
export const markedSkill = (text: string) =>
  text.replace(/^---\n[\s\S]*?\n---\n/, (front) => `${front}\n${SKILL_MARK}\n`);

const lstat = (path: string) => lstatSync(path, { throwIfNoEntry: false });
const isFolder = (path: string) =>
  statSync(path, { throwIfNoEntry: false })?.isDirectory() === true;

// Ours is a link to a skill folder of an integration, wherever the repo was when it was made.
const isOurLink = (path: string) =>
  lstat(path)?.isSymbolicLink() === true &&
  /integrations[\\/](agents|claude-code)[\\/]skill[\\/]?$/.test(readlinkSync(path));

const skillFile = (path: string) => join(path, "SKILL.md");

/** Whose `scratchpad` skill is at `path`: ours as a link or as a file, the person's, or nobody's. */
const skillAt = (path: string): "link" | "file" | "theirs" | "none" => {
  if (isOurLink(path)) return "link";
  if (!lstat(path)) return "none";
  if (!isFolder(path)) return "theirs";
  const text = read(skillFile(path));
  return text === undefined ? "none" : text.includes("<!-- scratchpad:skill") ? "file" : "theirs";
};

/** Whether the agent has a `scratchpad` skill that we put there. */
export const hasOurSkill = (adapter: Adapter, ctx: Context) =>
  ["link", "file"].includes(skillAt(skillOf(adapter, ctx)));

/** Whether there was one of ours to remove. What else the person keeps in the folder stays in it. */
const removeSkill = (path: string) => {
  const at = skillAt(path);
  if (at === "link") rmSync(path);
  if (at === "file") {
    rmSync(skillFile(path));
    if (lstat(path)?.isDirectory() && readdirSync(path).length === 0) rmdirSync(path);
  }
  return at === "link" || at === "file";
};

/** How the skill at `path` stands against `skill`. */
const skillState = (path: string, skill: Context["skill"]): State => {
  const at = skillAt(path);
  if (at === "none") return "missing";
  const same =
    "link" in skill
      ? at === "link" && readlinkSync(path) === skill.link
      : at === "file" && read(skillFile(path)) === skill.text;
  return same ? "same" : "differs";
};

/** A link takes the folder's place: only ours, or a folder holding nothing but our skill. */
const canLinkAt = (path: string, at: ReturnType<typeof skillAt>) => {
  const here = lstat(path);
  return (
    !here ||
    at === "link" ||
    (here.isDirectory() && readdirSync(path).every((name) => at === "file" && name === "SKILL.md"))
  );
};

const placeSkill = (adapter: Adapter, ctx: Context) => {
  const path = skillOf(adapter, ctx);
  const { skill } = ctx;
  if (skillState(path, skill) === "same") return () => {};
  const at = skillAt(path);
  if (at === "theirs" || ("link" in skill && !canLinkAt(path, at)))
    throw new Refused(`${path} is already there and isn't the scratchpad's: move it, then re-run`);
  return () => {
    if ("link" in skill) {
      rmSync(path, { recursive: true, force: true });
      mkdirSync(dirname(path), { recursive: true });
      symlinkSync(skill.link, path);
    } else {
      if (at === "link") rmSync(path);
      mkdirSync(path, { recursive: true });
      writeFileSync(skillFile(path), skill.text);
    }
  };
};

// ── The whole agent ──────────────────────────────────────────────────────────────────────────────

const stateOf = ({ path, state }: Entry): State => {
  const text = read(path);
  if (text === undefined) return "missing";
  try {
    return state(text);
  } catch (e) {
    if (!(e instanceof Refused)) throw e;
    return "unreadable";
  }
};

/** How the agent's wiring stands against what `ctx` would write. */
export const wiringOf = (adapter: Adapter, ctx: Context) => ({
  mcp: stateOf(adapter.mcp(ctx)),
  skill: skillState(skillOf(adapter, ctx), ctx.skill),
  instructions: stateOf(instructionsOf(adapter, ctx)),
});

const retire = (adapter: Adapter, ctx: Context) => {
  for (const where of adapter.retired ?? []) rmSync(where(ctx), { recursive: true, force: true });
};

export const installAgent = (adapter: Adapter, ctx: Context) => {
  const steps = [...planAll(adapter, ctx, true), placeSkill(adapter, ctx)];
  for (const step of steps) step?.();
  if (adapter.mcpCommand && stateOf(adapter.mcp(ctx)) !== "same") {
    ctx.run(adapter.mcpCommand.remove, { mayFail: true });
    ctx.run(adapter.mcpCommand.add(ctx.server));
  }
  retire(adapter, ctx);
};

/** Takes the agent's wiring away, and says whether there was any. */
export const uninstallAgent = (adapter: Adapter, ctx: Context) => {
  const steps = planAll(adapter, ctx, false).filter((step) => step !== undefined);
  const hadServer = ["same", "differs"].includes(stateOf(adapter.mcp(ctx)));
  if (adapter.mcpCommand) ctx.run(adapter.mcpCommand.remove, { mayFail: true });
  for (const step of steps) step();
  const hadSkill = removeSkill(skillOf(adapter, ctx));
  retire(adapter, ctx);
  return steps.length > 0 || hadServer || hadSkill;
};
