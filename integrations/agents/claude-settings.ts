// The part of ~/.claude/settings.json the installer owns: our permissions, added and removed
// without touching anything else there. Pure, so it can be tested without a real HOME.
import type { JsonOp } from "./formats";

type Hook = { type: string; command: string; timeout?: number };
export type Settings = {
  hooks?: Record<string, { matcher?: string; hooks: Hook[] }[]>;
  permissions?: { allow?: string[] };
  [k: string]: unknown;
};

export const ALLOW = [
  ...[
    "search",
    "get",
    "links",
    "create",
    "append",
    "update",
    "replace",
    "history",
    "revision",
    "diff",
    "tags",
    "pins",
    "views",
    "share_preview",
    "shares",
    "trash",
  ].map((t) => `mcp__scratchpad__scratchpad_${t}`),
  ...[
    "pad ls:*",
    "pad show:*",
    "pad links:*",
    "pad history:*",
    "pad diff:*",
    "pad tags",
    "pad pins",
    "pad shares",
    "pad trash",
    "pad status",
  ].map((c) => `Bash(${c})`),
];

// Permissions earlier installs added for the agent hooks, which are gone: removed on every run.
const RETIRED_ALLOW = new Set([
  "mcp__scratchpad__scratchpad_hooks",
  "Bash(pad hooks)",
  "Bash(pad hooks preview:*)",
]);

// Earlier installs added Claude Code hooks: first as scripts (`bun …/integrations/claude-code/
// <script>.ts`), then as `pad hook <name>`. Matched by shape rather than by path, so entries from
// any pad or bun path are found; the installer adds none any more, only removes these.
const SCRIPTS = /integrations\/claude-code\/(session-start|record-edit|review-hook)\.ts$/;
const PAD_HOOK = /(^|\/)pad hook (session-start|record-edit|review)$/;

const isOurs = (h: Hook) => SCRIPTS.test(h.command) || PAD_HOOK.test(h.command);

/** The settings with everything we ever added removed; the user's own entries stay as they were. */
export function withoutOurs(s: Settings): Settings {
  const next: Settings = { ...s };
  if (s.hooks) {
    const hooks: NonNullable<Settings["hooks"]> = {};
    for (const [event, groups] of Object.entries(s.hooks)) {
      const kept = groups
        .map((g) => ({ ...g, hooks: g.hooks.filter((h) => !isOurs(h)) }))
        .filter((g) => g.hooks.length);
      if (kept.length) hooks[event] = kept;
    }
    // A `hooks` key left holding only what we added goes with it.
    if (Object.keys(hooks).length || !Object.keys(s.hooks).length) next.hooks = hooks;
    else delete next.hooks;
  }
  if (s.permissions?.allow)
    next.permissions = {
      ...s.permissions,
      allow: s.permissions.allow.filter((p) => !ALLOW.includes(p) && !RETIRED_ALLOW.has(p)),
    };
  return next;
}

/** The settings with our current permissions, replacing anything an earlier install added. */
export function withOurs(s: Settings): Settings {
  const next = withoutOurs(s);
  return {
    ...next,
    permissions: { ...next.permissions, allow: [...(next.permissions?.allow ?? []), ...ALLOW] },
  };
}

/** The same, as an edit of the settings document the installer applies with the others. */
export const ALLOW_OP: JsonOp = {
  has: (doc) => JSON.stringify(withoutOurs(doc)) !== JSON.stringify(doc),
  add: (doc) => replace(doc, withOurs(doc)),
  remove: (doc) => {
    const next = withoutOurs(doc);
    // An allowlist left holding only ours goes with it.
    if (next.permissions && next.permissions.allow?.length === 0) {
      const { allow: _, ...rest } = next.permissions;
      if (Object.keys(rest).length) next.permissions = rest;
      else delete next.permissions;
    }
    replace(doc, next);
  },
};

const replace = (doc: Record<string, unknown>, next: Settings) => {
  for (const key of Object.keys(doc)) delete doc[key];
  Object.assign(doc, next);
};
