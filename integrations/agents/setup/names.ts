// Apart from the adapters, so that `pad`'s help and completions name the agents without loading how
// each is set up.
export const AGENT_NAMES = ["claude-code", "codex", "opencode", "antigravity"] as const;
export type AgentName = (typeof AGENT_NAMES)[number];
