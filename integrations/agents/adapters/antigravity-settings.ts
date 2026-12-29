// The rules `pad agent` owns in Antigravity's `permissions`: `mcp(server/tool)` for a tool and
// `command(words)` for a command starting with those words. Ask wins over allow.
import { LISTS, READS, TOOLS } from "@integrations/agents/setup/allowed";

// Its shell has no PAD_AGENT, so it runs `pad --agent antigravity …`; the flag may also come last.
const PADS = ["pad --agent antigravity", "pad"];

export const ALLOW = [
  ...TOOLS.map((t) => `mcp(scratchpad/${t})`),
  ...PADS.flatMap((pad) => [...READS, ...LISTS].map((c) => `command(${pad} ${c})`)),
];

// `pad trash` lists, but a rule for it also matches what follows it. The regex is for a flag in
// between; the plain rules hold whether or not a regex matches a longer command. `pad api` sends
// any request, a delete for good included.
export const ASK = PADS.flatMap((pad) => [
  `command(${pad} trash purge)`,
  `command(${pad} trash restore)`,
  `command(regex:${pad} trash .*)`,
  `command(${pad} api)`,
]);
