# Coding agents

```sh
bun run setup --agent claude-code [--agent codex …]   # --no-service: skip the local server
bun run setup --agent codex --scope notes:delete:self # also let that agent delete notes (see below)
bun run setup --uninstall --agent codex              # that agent's wiring and sign-in only; without --agent, everything
```

Run it from the main checkout: it records the paths of the folder it runs in. Known agents: `claude-code`, `codex`, `opencode`, `antigravity`; an unknown name lists them. It installs `pad` and the local service once, then each named agent's wiring. Re-running changes nothing. Each file it edits is backed up first (`<file>.bak-scratchpad`) and keeps what you wrote there, except the few keys it owns: a value you set yourself in one of those is replaced ([When you already set it yourself](#when-you-already-set-it-yourself)). An uninstall puts a file back as it was when nothing changed since. A file it can't safely edit (JSON with comments, a TOML table written inline) is left alone, with a message saying what to add by hand.

## Each agent's own sign-in

Setting an agent up opens your browser once to approve **one sign-in for that agent** (OAuth, like `pad login`, under the name of the agent), which its MCP server and the `pad` it runs both use. The approval screen suggests who its writes are by (`claude` for Claude Code), and you can type another name. It is stored in `~/.config/scratchpad/agents/<name>.json` (mode `0600`), and the agent's configuration only names it: the MCP entry as `<bun> <repo>/src/mcp.ts --agent <name>`, its shell as `PAD_AGENT=<name>`. No token is in `~/.claude.json`, `~/.codex/config.toml`, `opencode.json`, `mcp_config.json`, or in the process's arguments. It appears in Settings › Connected apps, refreshes itself, and can be revoked there.

It is **narrower than yours**: `notes:read:self`, `notes:write:self`, `views:read:self`, `views:write:self`, `shares:read:self`, `trash:read:self`, `trash:restore:self` and `activity:read:self`. So an agent can't delete a note, make a public share link, purge the trash, revert activity, run recurring notes, export, import, list backups or manage sessions: the API answers `403 forbidden` naming the scope. To widen it, say so: `bun run setup --agent codex --scope notes:delete:self` (repeatable) replaces its sign-in with one that has the defaults plus what you named; running the command again without `--scope` narrows it back. Both revoke the old sign-in once you approve the new one. `bun run setup --uninstall --agent codex` revokes the sign-in and deletes the file. The server it is for is the one `pad login` points at (or `PAD_URL`); one that asks for no token (your local server without `PAD_TOKEN`) needs no approval and the file only names it.

What the agent can't do, you do with your own `pad`: in your own shell, bare `pad` uses your `pad login`. In the agent's shell `PAD_AGENT` makes it the agent's, and `pad --agent <name>` does the same anywhere. An agent chosen by name is the whole answer: `PAD_TOKEN`, `PAD_URL`, `PAD_TOKEN_FILE` and `PAD_AUTHOR` are not read, and without its file `pad` stops and says to run the setup, rather than act as you. `pad login` and `pad logout` are for your own sign-in, so they refuse there too. Credentials for scripts and apps: [tokens.md](tokens.md).

### Common cases

| You want                                        | Run                                                                                                                                                                                                                                                  |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| An agent that may tidy up (delete to the trash) | `bun run setup --agent claude-code --scope notes:delete:self`                                                                                                                                                                                        |
| An agent that may publish share links           | `bun run setup --agent codex --scope shares:write:self`                                                                                                                                                                                              |
| An agent that may run recurring notes           | `bun run setup --agent codex --scope recurring:run:self`                                                                                                                                                                                             |
| Back to the defaults                            | `bun run setup --agent codex` (no `--scope`: the sign-in is replaced by the default one)                                                                                                                                                             |
| See or revoke what an agent holds               | Settings › Connected apps                                                                                                                                                                                                                            |
| An agent with no adapter                        | `pad login <url>` with `XDG_CONFIG_HOME` set to a folder of its own, then `--token-file <that>/scratchpad/config.json` in its MCP entry (a file only you can read; that sign-in has all of `pad`'s scopes, not the narrow ones, and writes as `pad`) |

When an agent hits a missing scope the API answers `403 forbidden` and the message names it (`needs notes:delete:self`): the agent should tell you rather than work around it. Deleting, exporting and backups are better done with your own `pad`. There is no shell completion for `--scope`: a scope that doesn't exist is refused with the list of the ones that do, and the table is in [http.md](http.md#scopes).

**Moving from an older install:** your `~/.config/scratchpad/config.json` login keeps working, and an old entry without `--agent` still uses it, with all your access. Re-run `bun run setup --agent <name>` for each agent and restart its sessions to move it onto its own narrow sign-in. One made before sign-ins said who and where from is asked for again by the same command, and Claude Code's writes are then by `claude` rather than `claude-code`: what it wrote before keeps its name, and `author:claude` finds both.

`--token-file <path>` (the MCP server) or `PAD_TOKEN_FILE` (the MCP server and `pad`) points it at any file shaped like `config.json`, for a client that isn't one of the adapters (`--agent` and `PAD_AGENT` come first). A file named this way is the whole answer: a `PAD_TOKEN` or `PAD_URL` in the agent's shell doesn't override it (it would give the agent your full access).

## What the scratchpad needs from an agent

Enough to wire up an agent with no adapter by hand:

- **The MCP server**, over stdio, named `scratchpad`: `<bun> <repo>/src/mcp.ts --agent <name>`, with no secret in its environment or arguments. Its tools: `scratchpad_search|count|get|links|create|append|update|replace|history|revision|restore_revision|diff|activity|delete|restore|trash|tags|spaces`, pins (`scratchpad_pins`, `scratchpad_pin`, `scratchpad_unpin`), the views (`scratchpad_views`, `scratchpad_save_view`, `scratchpad_update_view`, `scratchpad_duplicate_view`, `scratchpad_delete_view`, `scratchpad_restore_view`) and sharing (`scratchpad_share_preview`, `scratchpad_share`, `scratchpad_unshare`, `scratchpad_shares`). Writes of an agent with its own sign-in are by the author you approved (`codex`), through `mcp`, from the program it was set up as (`codex-cli`): a credential tied to an author writes as it, whatever the client says. Without one (`pad login`'s credentials, or no token) they are attributed to the name the client gives itself in the MCP handshake (`clientInfo.name`), normalized: lowercase, each run of other characters a `-`, at most 40 characters, `agent` for a client with no usable name. So no setting is needed to tell agents apart; `PAD_AUTHOR` in the server's environment would override it. `author:agent` finds every agent's notes.
- **The skill** `integrations/agents/skill/` (a folder with `SKILL.md`), linked as `scratchpad` into the agent's skills folder: when to use the scratchpad, tagging and logging conventions.
- **The instructions block** `integrations/agents/instructions.md` in the agent's global instructions file, between `<!-- scratchpad:start/end -->` markers: search before asking, save when told to remember, never delete unprompted.
- **`PAD_AGENT=<name>`** in the agent's shell, so `pad` run by the agent uses its sign-in and writes as it rather than as you; where the shell can't be given one, the instructions block says `pad --agent <name>`.
- **Permissions**, where the agent has an allowlist: the read-only tools and `pad` commands may run without asking; deletes, saving a view and sharing should ask, since sharing makes a note public to whoever holds its link.

## The adapters

Each is an entry in `integrations/agents/adapters.ts`: supporting another agent is another entry. The formats (a JSON key, a TOML table, a command, a Markdown block) are `formats.ts` and `engine.ts`.

| Agent         | Writes                                                                                                                                                                                                                        | Lacks                                                                                                                                                                                                                                                                                                                                    | Its documentation                                                                                                                                                                                                                                                   |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `claude-code` | `claude mcp add --scope user`; skill in `~/.claude/skills`; block in `~/.claude/CLAUDE.md`; `env.PAD_AGENT = claude-code` and the allowlist (`claude-settings.ts`) in `~/.claude/settings.json`. Follows `CLAUDE_CONFIG_DIR`. | Nothing.                                                                                                                                                                                                                                                                                                                                 | [MCP](https://code.claude.com/docs/en/mcp), [skills](https://code.claude.com/docs/en/skills), [CLAUDE.md](https://code.claude.com/docs/en/memory), [settings](https://code.claude.com/docs/en/settings), [permissions](https://code.claude.com/docs/en/permissions) |
| `codex`       | `[mcp_servers.scratchpad]` and `[shell_environment_policy.set] PAD_AGENT = "codex"` in `~/.codex/config.toml`; skill in `~/.agents/skills`; block in `~/.codex/AGENTS.md`. Follows `CODEX_HOME`.                              | No allowlist written: it asks before each tool.                                                                                                                                                                                                                                                                                          | [MCP](https://developers.openai.com/codex/mcp), [skills](https://developers.openai.com/codex/skills), [AGENTS.md](https://developers.openai.com/codex/guides/agents-md), [config](https://developers.openai.com/codex/config-reference)                             |
| `opencode`    | `mcp.servers.scratchpad` (`type: local`) in `~/.config/opencode/opencode.json`; skill in `~/.config/opencode/skills`; block in `~/.config/opencode/AGENTS.md`.                                                                | No setting for its shell's environment: its instructions say `pad --agent <name>`, and a bare `pad` there is yours. No allowlist written. Needs OpenCode's V2 config (servers under `mcp.servers`); an `opencode.jsonc` with comments is left for you. It also reads `~/.claude/skills`, so with `claude-code` the skill is found twice. | [MCP](https://opencode.ai/docs/mcp-servers), [skills](https://opencode.ai/docs/skills), [rules](https://opencode.ai/docs/rules), [config](https://opencode.ai/docs/config)                                                                                          |
| `antigravity` | `mcpServers.scratchpad` in `~/.gemini/config/mcp_config.json`; skill in `~/.gemini/config/skills` (read by its CLI, `agy`, and its app); block in `~/.gemini/GEMINI.md`.                                                      | No setting for its shell's environment: its instructions say `pad --agent <name>`, and a bare `pad` there is yours. No allowlist written.                                                                                                                                                                                                | [MCP](https://antigravity.google/docs/mcp/), [skills](https://antigravity.google/docs/skills/), [rules](https://antigravity.google/docs/rules/), [CLI](https://antigravity.google/docs/cli/reference/)                                                              |

Antigravity CLI replaced Gemini CLI on 2026-06-18, so there is no `gemini-cli` adapter. Cursor has none yet: its documentation couldn't be checked when the adapters were written (its docs addresses redirected off its site). Wire either by hand from the list above.

## When you already set it yourself

The installer owns a few keys outright. It doesn't tell your value from the one it writes, so if you set one of them yourself before installing, **the install replaces your value and the uninstall deletes it**. It says nothing when it does. In a file, your value isn't lost: it stays in `<file>.bak-scratchpad`, which the uninstall leaves in place. Claude Code's MCP server is the exception (below).

| Agent         | Key it owns                                                                 | If you had set it yourself                                                                                                                                     |
| ------------- | --------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `claude-code` | `env.PAD_AGENT` in `settings.json`                                          | Becomes `claude-code`; removed on uninstall. Your other `env` entries stay, but for a `PAD_AUTHOR` of `claude-code`, which earlier installs set.               |
| `claude-code` | the user-scope MCP server `scratchpad` (`claude mcp add`)                   | Replaced by `<bun> <repo>/src/mcp.ts --agent claude-code`; removed on uninstall. **No backup**: it goes through `claude mcp`, not a file the installer copies. |
| `opencode`    | `mcp.servers.scratchpad` in `opencode.json`                                 | Replaced; removed on uninstall (and the file with it, if nothing else is left in it).                                                                          |
| `antigravity` | `mcpServers.scratchpad` in `mcp_config.json`                                | Same as `opencode`.                                                                                                                                            |
| `codex`       | `[mcp_servers.scratchpad]`, `PAD_AGENT` in `[shell_environment_policy.set]` | Not replaced: TOML can't hold a key twice, so the install refuses that agent and says to add it by hand. Your file is untouched.                               |

Everything else is merged, not replaced. The permissions add ours to your `allow` list and remove only ours. The instructions block lives between its own markers. A skill folder named `scratchpad` that isn't the installer's link makes the install refuse.

So, for a different author or server than the installer's:

- **A different author for an agent's writes:** type it on the approval screen. `PAD_AUTHOR` doesn't change it afterwards: disconnect the agent in Settings › Connected apps and run `bun run setup --agent <name>` again to be asked again.
- **Your own `pad` in an agent's shell:** `env -u PAD_AGENT pad …` for one command. Re-running the install sets `PAD_AGENT` back.
- **After an uninstall took your value:** copy it back from `<file>.bak-scratchpad`, or re-add your Claude Code server with `claude mcp add`.

Making the installer keep your value would need it to record what it wrote, and to refuse, rather than replace, a value it didn't write. That's the change to ask for if this gets in the way.

## Who a note's author is

When a note's author isn't what you expected, the first rule that applies decides:

| Written through                              | Author                                                                                                                                                                                                                                                                          |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| the MCP server over stdio (`src/mcp.ts`)     | The author its sign-in was approved with; on a server that asks for no token, the one the setup asked for; with `pad login`'s browser sign-in, that one's author (`human` unless you typed another); with a token, `PAD_AUTHOR` in the server's environment, else the client's handshake name normalized (`Codex CLI` → `codex-cli`), else `agent`. |
| the MCP server over HTTP (`src/mcp/http.ts`) | The author the person approved on the consent screen: the name the client registered with, normalized (`unnamed-app` when it gave none), unless they typed another or chose themselves (`human`). `PAD_AUTHOR` doesn't apply.                                                   |
| `pad`                                        | The author of its sign-in: `human` after `pad login` (the approval screen starts from You), the agent's with `--agent` or `PAD_AGENT`. With a token, `PAD_AUTHOR` in its environment, else `human`.                                                                             |
| the PWA                                      | `human`.                                                                                                                                                                                                                                                                        |

Each write also says where it came from, its `client` and `caller` ([http.md](http.md#who-and-where-from)):

| Written by you or an agent           | `author`                 | `client`              | `caller`              |
| ------------------------------------ | ------------------------ | --------------------- | --------------------- |
| you, in the PWA                      | `human`                  | `pwa`                 | none                  |
| you, in a terminal (`pad`)           | `human`                  | `pad`                 | none                  |
| you, through a connected app         | `human`                  | `raycast`             | none                  |
| Claude Code, through its MCP server  | `claude`                 | `mcp`                 | `claude-code`         |
| Claude Code, running `pad`           | `claude`                 | `pad`                 | `claude-code`         |
| Claude on the web, desktop and phone | `claude`                 | `mcp`                 | `claude-ai`           |
| Codex, through its MCP server        | `codex`                  | `mcp`                 | `codex-cli`           |
| a script with `PAD_TOKEN`            | its header, else `human` | its header, else none | its header, else none |

`author:agent` in a search finds everything not written as `human`; `client:mcp` and `caller:claude-code` what came from there.

An agent may also say which **model** it is, since it can change between two writes of one sign-in: the `model` argument of the MCP tools that change something, `pad --model <id>`, or `PAD_MODEL` in its shell. The server's instructions and the skill ask for it. It is what the agent says of itself, not something its sign-in proves, and a change without it is recorded without one; `model:claude-opus-5-5` finds what one wrote.

## `pad` is compiled

`bun run build:pad` compiles `src/cli.ts` with bytecode into `dist/pad` (Bun's runtime included), several times faster to start than running from source ([effect.md](effect.md)). The PWA and the files `pad serve` needs are inside it too; `test/binary.test.ts` builds it and checks that.

The executable doesn't follow the source: **after changing or pulling code, run `bun run build:pad`** (the `~/.local/bin/pad` link picks the new one up), or `pad` keeps running the old code. `bun src/cli.ts …` always runs the source. The MCP server runs from source, and the systemd service builds its own executable each time it starts (`scripts/start.sh`), so neither needs a rebuild: restart the service (`systemctl --user restart scratchpad`) to serve pulled code.

Claude on the web, desktop and phone, and other hosted clients, reach the scratchpad over HTTP instead: the same tools, see [remote-mcp.md](remote-mcp.md).

The MCP server and CLI read the same client config, so `pad login <url>` switches both between the local server and Railway with no reinstall.

Earlier installs set `PAD_AUTHOR` in an agent's shell, or relied on Claude Code's `CLAUDECODE`: after pulling, run `bun run build:pad` and re-run `bun run setup --agent <name>`, or the agent's `pad` goes on with your own sign-in.

Earlier installs added Claude Code hooks; installing or uninstalling `claude-code` removes any an older install left, leaving your own entries as they are.
