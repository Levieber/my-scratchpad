// What agents are told (the skill, the instructions, the documentation pages) against the tools,
// commands, pages and scopes there are: an agent that follows a wrong name fails or guesses.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { TOOLS } from "@integrations/agents/setup/allowed";
import { AGENT_NAMES } from "@integrations/agents/setup/names";
import { isPadCommand, padCommandsIn } from "@test/pad-commands";
import { ROOT } from "@test/support";

import { Notes } from "@/mcp/tools";
import { GRANTABLE_SCOPES } from "@/modules/access/domain/oauth";
import { DOCS_LANGS } from "@/modules/docs/domain/docs";
import { docsPage, docsPages } from "@/modules/docs/server/manual/pages";

const read = (file: string) => readFileSync(join(ROOT, "integrations/agents", file), "utf8");
const skill = read("skill/SKILL.md");
const instructions = read("instructions.md");
const texts: [string, string][] = [
  ["the skill", skill],
  ["the instructions", instructions],
  ...DOCS_LANGS.flatMap((lang) =>
    docsPages(lang).map(({ name, app, advanced }): [string, string] => [
      `${lang}/${name}`,
      `${app}\n${advanced ?? ""}`,
    ]),
  ),
];

describe("what agents are told", () => {
  test.each(texts)("%s names only tools, commands, flags and scopes there are", (_, text) => {
    const tools = (text.match(/scratchpad_[a-z_]*[a-z]/g) ?? []).filter((t) => !(t in Notes.tools));
    const commands = padCommandsIn(text).filter((line) => {
      const [, command, , agent] = line.split(" ");
      // An agent's name is an argument, checked against the names rather than the commands.
      if (command === "agent" && agent && !agent.startsWith("--"))
        return !(AGENT_NAMES as readonly string[]).includes(agent);
      return !isPadCommand(line);
    });
    const scopes = (text.match(/\b[a-z]+:[a-z]+:(?:self|all)\b/g) ?? []).filter(
      (scope) => !(GRANTABLE_SCOPES as readonly string[]).includes(scope),
    );
    expect({ tools, commands, scopes }).toEqual({ tools: [], commands: [], scopes: [] });
  });

  test("every page the skill sends an agent to is one there is", () => {
    const line = skill.split("\n").find((l) => l.startsWith("- Useful pages:"))!;
    const pages = [...line.matchAll(/`([a-z-]+)`/g)].map(([, name]) => name!);
    expect(pages.length).toBeGreaterThan(3);
    expect(pages.filter((name) => !docsPage(name, "en"))).toEqual([]);
  });

  test("the setup page gives the agents `pad` knows and the rule the instructions have", () => {
    for (const lang of DOCS_LANGS) {
      const text = docsPage("connect-an-agent", lang)!.advanced!;
      for (const name of AGENT_NAMES) expect(text).toContain(`\`${name}\``);
      const rule = /```text\n([^`]+)\n```/.exec(text)![1]!;
      expect(instructions).toContain(rule);
    }
  });

  test("an agent isn't asked about reading and saving notes, and is about everything else", () => {
    const allowed: readonly string[] = TOOLS;
    const asked = Object.keys(Notes.tools).filter((name) => !allowed.includes(name));
    expect(asked.toSorted()).toEqual([
      "scratchpad_delete",
      "scratchpad_delete_view",
      "scratchpad_duplicate_view",
      "scratchpad_pin",
      "scratchpad_renew_share",
      "scratchpad_restore",
      "scratchpad_restore_revision",
      "scratchpad_restore_view",
      "scratchpad_save_view",
      "scratchpad_share",
      "scratchpad_starter_notes",
      "scratchpad_submit_form",
      "scratchpad_unpin",
      "scratchpad_unshare",
      "scratchpad_update_view",
    ]);
  });
});
