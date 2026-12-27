# Coding agents

```sh
pad agent add claude-code [codex …]           # set up agents
pad agent add codex --scope notes:delete:self # add a scope to that agent
pad agent list                                # status, author, and stale files
pad agent remove codex                        # remove wiring and sign-in
```

Requires `pad` ([install](releases.md#installing-pad)) and `pad login` (no Bun or checkout). Adapters: `claude-code`, `codex`, `opencode`, `antigravity`. Each gets an OAuth sign-in, `pad mcp` entry, skill, instructions block, and (where supported) permissions. Restart agent sessions after changes.

Re-running is idempotent. Edited files are backed up first (`<file>.bak-scratchpad`); unsafe formats (JSONC, inline TOML tables) are skipped with manual instructions. Removing restores unchanged files. `pad agent add`/`remove` refuse when `PAD_AGENT` or `--agent` is set so agents cannot widen themselves.

After `pad update`, running sessions keep the old MCP server until restarted. `pad agent list` flags outdated skills/instructions or server address changes; `pad agent add <name>` refreshes them.

## Each agent's own sign-in

Browser consent approves one OAuth grant per agent (`~/.config/scratchpad/agents/<name>.json`, mode `0600`), referenced by `<pad> mcp --agent <name>` and `PAD_AGENT=<name>` — never stored in agent configs or argv. Listed and revocable in **Account & access › Connected apps**.

- **Default scopes (`AGENT_SCOPES` in `src/modules/access/domain/oauth.ts`):** narrow read/write/views/shares-read/trash-restore/activity-read, and listing, reading and uploading files, only (no delete, public share creation, purge, revert, recurring run, export/import, backups, or session management). Missing scopes return `403 forbidden` naming the scope ([http.md](http.md#scopes)).
- **Agents set up before a default scope existed** keep the ones they were approved with, and get `403 forbidden` for the rest: `pad agent add <name>` again asks for the defaults of now.
- **Widening/narrowing:** `--scope <scope>` (repeatable) replaces the grant with defaults + listed scopes; re-running without `--scope` narrows back. Both revoke the old grant after approval. `pad agent remove` revokes and deletes the file.
- **Isolation:** `--agent`/`PAD_AGENT` ignores `PAD_TOKEN`, `PAD_URL`, `PAD_TOKEN_FILE`, and `PAD_AUTHOR`; missing agent file fails instead of acting as you. `pad` refuses to run when `PAD_URL` names a server other than the sign-in's, so nothing meant for one reaches the other; `pad mcp` only inherits its shell's `PAD_URL`, and goes on ignoring it. `pad login`/`logout` refuse there. `--token-file <path>` (MCP) or `PAD_TOKEN_FILE` (`pad`/MCP) similarly isolates non-adapter clients (`--agent`/`PAD_AGENT` take precedence). Use bare `pad` for operator tasks (delete, export, backups). Credentials guide: [tokens.md](tokens.md).

| Goal                          | Run                                                                                                                 |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Allow deleting to trash       | `pad agent add claude-code --scope notes:delete:self`                                                               |
| Allow publishing share links  | `pad agent add codex --scope shares:write:self`                                                                     |
| Allow running recurring notes | `pad agent add codex --scope recurring:run:self`                                                                    |
| Reset to defaults             | `pad agent add codex`                                                                                               |
| Inspect/revoke                | **Account & access › Connected apps**                                                                               |
| Agent without an adapter      | `XDG_CONFIG_HOME=<dir> pad login <url>`, then `--token-file <dir>/scratchpad/config.json` (holds all `pad` scopes!) |

**Switching `bun run setup` ↔ installed `pad`:** `pad agent add <name>` keeps the sign-in (pass existing `--scope`s to preserve widened access; re-authorizes grants lacking attribution).

## Manual wiring contract

- **MCP server (stdio):** named `scratchpad`, full path to `pad mcp --agent <name>`, no secrets in env/args. Tools: every `mcp` in [contracts/clients.toml](../contracts/clients.toml) that isn't an `mcp.no`.
- **Skill:** copy `integrations/agents/skill/SKILL.md` to `<skills>/scratchpad/SKILL.md` (marker line protects user-owned skills).
- **What the skill holds:** how to reach the scratchpad, conventions and safety. What a feature does is a documentation page the agent looks up (`src/modules/docs/server/manual/`).
- **Instructions:** `integrations/agents/instructions.md` between `<!-- scratchpad:start/end -->` markers.
- **Shell env:** `PAD_AGENT=<name>` (or instructions saying `pad --agent <name>`).
- **Permissions:** allow what `integrations/agents/setup/allowed.ts` does (tools marked read-only, and those that save a note); prompt on the rest.

## The adapters

Each agent is a file in `integrations/agents/adapters/`; `integrations/agents/setup/` has what they share (`formats.ts`, `engine.ts`, `wiring.ts`). No `gemini-cli` (use `antigravity`) or `cursor` adapter.

| Agent         | Writes                                                                                                                                                                                                     | Lacks / notes                                                                                                                                           | Docs                                                                                                                                                                 |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `claude-code` | `claude mcp add --scope user`; `~/.claude/skills`; `~/.claude/CLAUDE.md`; `env.PAD_AGENT` + allowlist (`allowed.ts`) in `~/.claude/settings.json` (`CLAUDE_CONFIG_DIR`)                                    | —                                                                                                                                                       | [MCP](https://code.claude.com/docs/en/mcp), [skills](https://code.claude.com/docs/en/skills), [settings](https://code.claude.com/docs/en/settings)                   |
| `codex`       | `[mcp_servers.scratchpad]`, `[shell_environment_policy.set] PAD_AGENT` in `~/.codex/config.toml`; `~/.agents/skills`; `~/.codex/AGENTS.md` (`CODEX_HOME`)                                                  | No allowlist written (prompts per tool)                                                                                                                 | [MCP](https://developers.openai.com/codex/mcp), [skills](https://developers.openai.com/codex/skills), [config](https://developers.openai.com/codex/config-reference) |
| `opencode`    | `mcp.servers.scratchpad` (`type: local`) in `~/.config/opencode/opencode.json`; `~/.config/opencode/skills`; `~/.config/opencode/AGENTS.md`                                                                | No shell env (uses `pad --agent`), no allowlist, V2 config only (`opencode.jsonc` skipped); also reads `~/.claude/skills` (duplicate if both installed) | [MCP](https://opencode.ai/docs/mcp-servers), [skills](https://opencode.ai/docs/skills), [config](https://opencode.ai/docs/config)                                    |
| `antigravity` | `mcpServers.scratchpad` in `~/.gemini/config/mcp_config.json`; `~/.gemini/config/skills`; `~/.gemini/GEMINI.md`; allowlist (+ ask on `trash purge`/`restore`) in `~/.gemini/antigravity-cli/settings.json` | No shell env (uses `pad --agent`); allowlist is CLI-only (app uses its own settings); Windows CLI matches whole commands only                           | [MCP](https://antigravity.google/docs/mcp/), [skills](https://antigravity.google/docs/skills/), [CLI](https://antigravity.google/docs/cli/reference/)                |

## When you already set it yourself

`pad agent add` owns these keys outright (replaces on add, removes on remove; originals stay in `<file>.bak-scratchpad` except Claude Code's MCP server):

| Agent         | Owned key                                                              | Behavior                                                                                        |
| ------------- | ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `claude-code` | `env.PAD_AGENT` (`settings.json`)                                      | Set to `claude-code`; removed with agent. Strips `PAD_AUTHOR=claude-code` and scratchpad hooks. |
| `claude-code` | MCP server `scratchpad` (`claude mcp add`)                             | Replaced/removed via `claude mcp` (**no backup**).                                              |
| `opencode`    | `mcp.servers.scratchpad`                                               | Replaced; removed with agent (deletes file if empty).                                           |
| `antigravity` | `mcpServers.scratchpad`                                                | Same as `opencode`.                                                                             |
| `codex`       | `[mcp_servers.scratchpad]`, `[shell_environment_policy.set] PAD_AGENT` | Refused untouched (TOML forbids duplicate keys); wire by hand.                                  |

Everything else merges. Permissions add/remove only matching rules; instruction blocks stay inside markers; user-owned `scratchpad` skills cause refusal.

- Change author: disconnect in **Connected apps** and re-run `pad agent add <name>` (`PAD_AUTHOR` won't override).
- Run your own `pad` inside an agent shell: `env -u PAD_AGENT pad …`.

## Who a note's author is

Attribution rules and `X-Pad-*` headers: [http.md](http.md#who-and-where-from). Summary (first match wins):

| Source                         | Author                                                                                                                                                               |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pad mcp` (stdio)              | Sign-in's approved author → else `pad agent add` choice (no-auth server) → `pad login` author (client `pad`) → `PAD_AUTHOR` → normalized `clientInfo.name` → `agent` |
| Remote MCP (`src/mcp/http.ts`) | Approved consent author (defaults to normalized `client_name` or `unnamed-app`, or `human`); `PAD_AUTHOR` ignored                                                    |
| `pad`                          | Sign-in's author (`human` for `pad login`, agent's for `--agent`/`PAD_AGENT`); with token, `PAD_AUTHOR` or `human`                                                   |
| PWA                            | `human`                                                                                                                                                              |

| Actor                     | `author`                     | `client`                  | `caller`                  |
| ------------------------- | ---------------------------- | ------------------------- | ------------------------- |
| You in PWA                | `human`                      | `pwa`                     | —                         |
| You in `pad`              | `human`                      | `pad`                     | —                         |
| You in connected app      | `human`                      | `raycast`                 | —                         |
| Claude Code (MCP / `pad`) | `claude`                     | `mcp` / `pad`             | `claude-code`             |
| Claude web/desktop/mobile | `claude`                     | `mcp`                     | `claude-ai`               |
| Codex (MCP)               | `codex`                      | `mcp`                     | `codex-cli`               |
| Script (`PAD_TOKEN`)      | bound / header, else `human` | bound / header, else none | bound / header, else none |

`author:agent` matches all non-`human` writes; agents self-report model via MCP `model`, `pad --model <id>`, or `PAD_MODEL` (`model:claude-opus-5-5`).

## Developing `pad`

```sh
bun run dev                       # local server (use PAD_DB=$(mktemp -d)/pad.db to protect real notes)
bun run pad add "a try"           # CLI from source against local server using isolated .dev-home/ (PAD_DEV_HOME overrides)
bun run pad --built agent list    # compiled dist/pad
bun run setup --agent codex       # wire real agent to repo source (keeps symlinked skill)
bun run setup --uninstall         # remove all setup wiring + setup-managed ~/.local/bin/pad & systemd unit
bun run build:pad                 # compile dist/pad; rebuild after changing or pulling code
ln -sf "$PWD/dist/pad" ~/.local/bin/pad   # once: use that build as your `pad`
```

- `bun run pad` ignores your home, sign-in, and shell `PAD_TOKEN`/`PAD_URL`/`PAD_AGENT`; reset with `rm -rf .dev-home`.
- Hosted clients use Streamable HTTP over `/mcp`: [remote-mcp.md](remote-mcp.md).
- Re-run `pad agent add <name>` after `pad login` to a different server.
