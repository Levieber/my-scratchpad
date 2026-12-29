// The coding agents `pad agent add <name>` knows, one file each, as each one's own documentation says,
// linked in its file. Supporting another is a file here, under a name in
// integrations/agents/setup/names.ts. Gemini's CLI has none: Antigravity took its place.
import type { Adapter } from "@integrations/agents/setup/adapter";

import { antigravity } from "./antigravity";
import { claudeCode } from "./claude-code";
import { codex } from "./codex";
import { opencode } from "./opencode";

export const ADAPTERS: readonly Adapter[] = [claudeCode, codex, opencode, antigravity];

export const adapterNamed = (name: string) => ADAPTERS.find((a) => a.name === name);
