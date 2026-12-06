// Installs and removes one agent's wiring (adapters.ts) under a HOME: its files edited through
// formats.ts, its skill linked, its MCP command run. pad and the local service are install.ts's,
// installed once for every agent.
import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readlinkSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";

import type { Adapter, Context } from "./adapters";
import { type Format, Refused } from "./formats";

type File = { path: string; format: Format<never>; ops: never[] };

/** The files the adapter edits, each once, with every edit it makes there. */
export const filesOf = (adapter: Adapter, ctx: Context): File[] => {
  const files = new Map<string, File>();
  for (const { path, format, op } of adapter.edits(ctx)) {
    const file = files.get(path) ?? { path, format, ops: [] };
    file.ops.push(op as never);
    files.set(path, file);
  }
  return [...files.values()];
};

export const skillLinkOf = (adapter: Adapter, ctx: Context) =>
  join(adapter.skills(ctx), "scratchpad");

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
  if (current === undefined || !format.has(current, ops)) return () => {};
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
      if (!install) return () => {};
      throw new Refused(
        `${file.path} ${e.message}: add the scratchpad there by hand (docs/agents.md says what it needs)`,
      );
    }
  });

const lstat = (path: string) => lstatSync(path, { throwIfNoEntry: false });

// Ours is a link to a skill folder of an integration, wherever the repo was when it was made.
const isOurLink = (path: string) =>
  lstat(path)?.isSymbolicLink() === true &&
  /integrations\/(agents|claude-code)\/skill\/?$/.test(readlinkSync(path));

const linkSkill = (adapter: Adapter, ctx: Context) => {
  const path = skillLinkOf(adapter, ctx);
  const ours = isOurLink(path);
  if (ours && readlinkSync(path) === ctx.skill) return () => {};
  if (!ours && lstat(path))
    throw new Refused(`${path} is already there and isn't the scratchpad's: move it, then re-run`);
  return () => {
    rmSync(path, { force: true });
    mkdirSync(dirname(path), { recursive: true });
    symlinkSync(ctx.skill, path);
  };
};

const retire = (adapter: Adapter, ctx: Context) => {
  for (const where of adapter.retired ?? []) rmSync(where(ctx), { recursive: true, force: true });
};

export const installAgent = (adapter: Adapter, ctx: Context) => {
  const steps = [...planAll(adapter, ctx, true), linkSkill(adapter, ctx)];
  for (const step of steps) step();
  if (adapter.mcpCommand) {
    ctx.run(adapter.mcpCommand.remove, { mayFail: true });
    ctx.run(adapter.mcpCommand.add(ctx.server));
  }
  retire(adapter, ctx);
};

export const uninstallAgent = (adapter: Adapter, ctx: Context) => {
  const steps = planAll(adapter, ctx, false);
  if (adapter.mcpCommand) ctx.run(adapter.mcpCommand.remove, { mayFail: true });
  for (const step of steps) step();
  const link = skillLinkOf(adapter, ctx);
  if (isOurLink(link)) rmSync(link);
  retire(adapter, ctx);
};
