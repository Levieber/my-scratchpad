# Claude Code integration

```sh
bun run setup:claude                  # --no-service: skip the local server · --uninstall: remove it all
```

Run it from the main checkout: it records the paths of the folder it runs in. It is idempotent and backs up `~/.claude/settings.json` to `settings.json.bak-scratchpad`. It installs, at user scope:

- **MCP server** `scratchpad` (`src/mcp.ts`) → tools `scratchpad_search|get|create|append|update|history|diff|delete|restore`, attributed to the name the client gives itself in the MCP handshake (`clientInfo.name`), normalized: Claude Code's is `claude-code`, a client calling itself `Codex CLI` would write as `codex-cli` (a delete goes to Recently deleted for 30 days; `scratchpad_trash`, read-only, lists it); `scratchpad_delete_view` and `scratchpad_restore_view` by name; `scratchpad_views`, read-only: the saved searches and the layout each is shown in, and `scratchpad_save_view`, which saves one only when you ask; `scratchpad_shares`, read-only, the notes shared by link, and `scratchpad_share`/`scratchpad_unshare`, which make or revoke a public read-only link only when you ask (they are left out of the allowlist, so Claude Code asks first).
- **Skill** `~/.claude/skills/scratchpad` → symlink to `integrations/claude-code/skill/`: when to use the scratchpad, kinds, tagging and logging conventions.
- **Permissions** → the non-destructive MCP tools and read-only `pad` commands run without prompts; delete still asks, and so does saving a view (it changes what the app shows you). Which settings entries are ours is in `settings.ts`.
- **`~/.claude/CLAUDE.md`** → a managed block (`integrations/claude-code/CLAUDE.snippet.md`) between `<!-- scratchpad:start/end -->` markers.
- **`pad`** on the PATH (`~/.local/bin/pad` → `dist/pad`, built by `bun run build:pad`) and, unless `--no-service`, a `scratchpad.service` systemd user unit on `127.0.0.1:7777`.

It adds no Claude Code hooks; a re-run or `--uninstall` removes any an older install left, leaving your own entries as they are.

## `pad` is compiled

`bun run build:pad` compiles `src/cli.ts` with bytecode into `dist/pad` (Bun's runtime included), several times faster to start than running from source ([effect.md](effect.md)). The PWA and the files `pad serve` needs are inside it too; `test/binary.test.ts` builds it and checks that.

The executable doesn't follow the source: **after changing or pulling code, run `bun run build:pad`** (the `~/.local/bin/pad` link picks the new one up), or `pad` keeps running the old code. `bun src/cli.ts …` always runs the source. The MCP server runs from source, and the systemd service builds its own executable each time it starts (`scripts/start.sh`), so neither needs a rebuild: restart the service (`systemctl --user restart scratchpad`) to serve pulled code.

Claude on the web, desktop and phone, and other hosted clients, reach the scratchpad over HTTP instead: the same tools, see [remote-mcp.md](remote-mcp.md).

The MCP server and CLI read the same client config, so `pad login <url> <token>` switches both between the local server and Railway with no reinstall.

Inside Claude Code shells, `pad` writes are attributed to `claude-code` automatically (Claude Code sets `CLAUDECODE=1`); `PAD_AUTHOR` overrides.

The MCP server takes its author from each client rather than from configuration, so any agent wired to `src/mcp.ts` (Codex, Cursor, Gemini CLI…) writes under its own name with nothing to set: lowercase, each run of other characters a `-`, at most 40 characters, and `agent` for a client with no usable name. `author:agent` finds every agent's notes. `PAD_AUTHOR` in the MCP server's environment wins over the client's name, for a different label.
