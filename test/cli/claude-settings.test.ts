import { describe, expect, test } from "bun:test";

import {
  ALLOW,
  type Settings,
  withOurs,
  withoutOurs,
} from "@integrations/agents/adapters/claude-settings";

const mine: Settings = {
  model: "opus",
  hooks: { Stop: [{ hooks: [{ type: "command", command: "notify-send done" }] }] },
  permissions: { allow: ["Bash(ls:*)"] },
};

const commands = (s: Settings) =>
  Object.entries(s.hooks ?? {}).flatMap(([event, groups]) =>
    groups.flatMap((g) =>
      g.hooks.map((h) => [event, g.matcher, h.command].filter(Boolean).join(" ")),
    ),
  );

// What the last install with hooks wrote: `pad hook <name>` per event, and their permissions.
const hookInstall = (pad: string): Settings => ({
  hooks: {
    Stop: [
      { hooks: [{ type: "command", command: "notify-send done" }] },
      { hooks: [{ type: "command", command: `${pad} hook review`, timeout: 10 }] },
    ],
    SessionStart: [{ hooks: [{ type: "command", command: `${pad} hook session-start` }] }],
    PostToolUse: [
      {
        matcher: "Edit|Write|MultiEdit|NotebookEdit",
        hooks: [{ type: "command", command: `${pad} hook record-edit` }],
      },
    ],
  },
  permissions: {
    allow: ["Bash(ls:*)", "mcp__scratchpad__scratchpad_hooks", "Bash(pad hooks)", ...ALLOW],
  },
});

describe("Claude Code settings", () => {
  test("installing adds the permissions, no hooks, and keeps the user's own settings", () => {
    const s = withOurs(mine);
    expect(commands(s)).toEqual(["Stop notify-send done"]);
    expect(s["model"]).toBe("opus");
    expect(s.permissions?.allow).toEqual(["Bash(ls:*)", ...ALLOW]);
  });

  test("installing twice leaves one copy", () => {
    expect(withOurs(withOurs(mine))).toEqual(withOurs(mine));
  });

  test("uninstalling restores the user's settings", () => {
    expect(withoutOurs(withOurs(mine))).toEqual(mine);
  });

  test("re-installing over an install with hooks removes every hook entry", () => {
    const s = withOurs(hookInstall("/home/u/.local/bin/pad"));
    expect(commands(s)).toEqual(["Stop notify-send done"]);
    expect(s.permissions?.allow).toEqual(["Bash(ls:*)", ...ALLOW]);
  });

  test("uninstalling an install with hooks leaves only the user's settings", () => {
    const s = withoutOurs(hookInstall("/old/pad"));
    expect(commands(s)).toEqual(["Stop notify-send done"]);
    expect(s.permissions?.allow).toEqual(["Bash(ls:*)"]);
  });

  test("a hooks key holding only our entries is removed", () => {
    const only: Settings = {
      hooks: {
        SessionStart: [{ hooks: [{ type: "command", command: "pad hook session-start" }] }],
      },
    };
    expect(withoutOurs(only)).toEqual({});
  });

  test("an install that ran each hook as a script is cleaned up", () => {
    const scripts: Settings = {
      hooks: {
        SessionStart: [
          {
            hooks: [
              { type: "command", command: "/b/bun /r/integrations/claude-code/session-start.ts" },
            ],
          },
        ],
        Stop: [
          {
            hooks: [
              { type: "command", command: "/b/bun /r/integrations/claude-code/review-hook.ts" },
            ],
          },
        ],
        PostToolUse: [
          {
            matcher: "Edit|Write|MultiEdit|NotebookEdit",
            hooks: [
              { type: "command", command: "/b/bun /r/integrations/claude-code/record-edit.ts" },
            ],
          },
        ],
      },
    };
    expect(commands(withOurs(scripts))).toEqual([]);
  });

  test("the user's own hooks that merely mention pad are left alone", () => {
    const own: Settings = {
      hooks: { Stop: [{ hooks: [{ type: "command", command: "pad hook review --dry-run" }] }] },
    };
    expect(withoutOurs(own)).toEqual(own);
  });
});
