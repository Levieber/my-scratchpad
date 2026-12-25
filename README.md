# Scratchpad

An API-first scratchpad shared by you and your AI agents. One HTTP API is the source of truth; the React PWA, the `pad` CLI and the MCP server (for Claude Code, and as a connector for Claude on the web, desktop and phone) are thin clients of it, so people and agents read and write the same notes with the same ease. Every change is kept with its author and can be diffed or restored, the Agents page shows what your agents changed, session by session, to review or undo in a click, and the PWA keeps working offline, merging its edits when it reconnects.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/app-dark.png">
  <img src="docs/images/app.png" alt="The PWA: the workspace rail, with the pages as a tree, beside an open page with its checklist and an embedded view of the tasks in progress with their due dates highlighted, one of them written by an agent">
</picture>

| Pages under pages                                                                                                                                                                                                     | Links between notes, both ways                                                                                                                 |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| <img src="docs/images/pages.png" alt="The notes as a tree of pages, a launch plan open onto the pages under it">                                                                                                      | <img src="docs/images/links.png" alt="A note reached through a [[link]], with the notes that link to it underneath">                           |
| **History, by who wrote it**                                                                                                                                                                                          | **A search as a board**                                                                                                                        |
| <img src="docs/images/history.png" alt="An agent's change to a checklist, as a diff beside the note's revisions, each with who wrote it and through which client, program and model">                                 | <img src="docs/images/board.png" alt="Launch tasks in columns by their status tag, each card showing its due date, in red when it has passed"> |
| **What your agents changed, to review or undo**                                                                                                                                                                       | **The same, on a phone**                                                                                                                       |
| <img src="docs/images/agents.png" alt="The Agents page: an agent's session, with the client, program and model it came through, open to the diff of a note it edited, with buttons to mark it reviewed or revert it"> | <img src="docs/images/agents-phone.png" width="260" alt="The same session on a phone, its diff underneath">                                    |
| **On a phone**                                                                                                                                                                                                        | **A note shared by link**                                                                                                                      |
| <img src="docs/images/phone.png" width="260" alt="A note open on a phone, its actions in one menu">                                                                                                                   | <img src="docs/images/shared.png" width="260" alt="A shared note as someone without access reads it">                                          |

<sub>Made by `bun run build:screenshots` from made-up notes; see [.agents/skills/screenshots/SKILL.md](.agents/skills/screenshots/SKILL.md).</sub>

```
                ┌──────────── Bun server (src/server.ts) ────────────┐
 PWA (React) ──▶│ /api/notes …   /openapi.json   /llms.txt           │──▶ SQLite + FTS5
 pad CLI ──────▶│ Bearer token, or the PWA's session cookie          │    (local file or
 MCP (Claude) ─▶│ every note records who wrote it, and where from    │     Railway volume)
 curl / agents ▶└────────────────────────────────────────────────────┘
```

**Stack:** Bun (runtime, bundler, tests, SQLite), Effect 4 (HTTP server and client, SQL, config, CLI, MCP server), React 19 for the PWA; oxlint, oxfmt and knip.

### Install `pad`

Download the file for your system from the [latest release](https://github.com/Levieber/my-scratchpad/releases/latest), make it executable and put it on your `PATH`; `pad update` keeps it current after that.

| System                | File                  |
| --------------------- | --------------------- |
| Linux (x64)           | `pad-linux-x64`       |
| Linux (arm64)         | `pad-linux-arm64`     |
| macOS (Apple silicon) | `pad-macos-arm64`     |
| Windows (x64)         | `pad-windows-x64.exe` |

```sh
# Linux (x64) — replaces atomically even while pad mcp runs
cp pad-linux-x64 ~/.local/bin/pad.new && chmod 755 ~/.local/bin/pad.new && mv ~/.local/bin/pad.new ~/.local/bin/pad

# Linux (arm64)
cp pad-linux-arm64 ~/.local/bin/pad.new && chmod 755 ~/.local/bin/pad.new && mv ~/.local/bin/pad.new ~/.local/bin/pad

# macOS (Apple silicon)
install -m 755 pad-macos-arm64 ~/.local/bin/pad

pad --version
```

On Windows, put `pad-windows-x64.exe` in a folder on your `PATH` and rename it `pad.exe`. The programs aren't signed with a Windows or macOS certificate (those cost money every year), so the first run shows a warning: Windows SmartScreen says "Windows protected your PC" (More info → Run anyway); macOS says it can't verify the developer (System Settings → Privacy & Security → Open Anyway, or `xattr -d com.apple.quarantine pad-macos-arm64`). Each release is signed another way, which `pad update` checks and you can too ([docs/releases.md](docs/releases.md)).

### Connect a coding agent

```sh
pad login https://pad.example.com   # your server; approve in the browser
pad agent add claude-code           # or codex, opencode, antigravity: approve its own, narrower sign-in
pad agent list                      # which are set up, and what a newer pad would refresh
```

The agent gets the scratchpad's tools (`pad mcp`), a skill and instructions; `pad agent remove <name>` undoes it ([docs/agents.md](docs/agents.md)).

### From source

```sh
bun install
bun run dev        # http://127.0.0.1:7777 with HMR
bun test           # API, migrations and architecture tests
bun run lint       # oxlint + oxfmt + knip
bun run pad ls     # the CLI from source, in a home of its own (docs/agents.md)
bun run build:pad  # compile `pad` into dist/pad
```

```sh
pad add "idea: …" --tag ideas        # or: echo … | pad add
pad ls [query] [--tag x]... [--author agent] [--client mcp] [--caller claude-code] [--model <id>] [--json]   # query: words, author:agent, client:mcp, '#tag', '#status:*', '#a|#b', in:<page>, @view; exclusions after --: pad ls -- -#log
pad history <id> · pad show <id> --rev <n> · pad diff <id> [--since <time>] · pad revert <id> <rev> [--if-match <updated_at>]   # who changed a note, what changed, and restoring a version
pad show <id> [--body] · pad links <id> · pad append <id> [--if-match <updated_at>] "…" · pad replace <id> [--all] [--if-match <updated_at>] -- "old" "new" · pad edit <id> [--update-links] · pad rm <id> [--if-match <updated_at>]
pad set <id> [--body "…" | --file f.md | --file -] [--title t] [--tag x... | --add-tag x... --remove-tag y... | --clear-tags] [--parent <id>|none] [--update-links] [--if-match <updated_at>]   # one revision
pad show --body <id> | sed 's/old/new/' | pad set <id> --file -   # raw markdown out and back in; set reads stdin only with --file -
pad views · pad views add <name> <query> [--layout board] [--sort -due] [--options '<json>'] · pad views set <name> [--query q] [--layout l|none] [--sort name|none] [--options '{"groupBy":{"hideNone":true}}'] · pad views copy <name> [new-name]   # views; options merge into the view's
pad activity [--author agent] [--client mcp] [--unreviewed] · pad activity show <id> · pad activity review <id>... · pad activity revert <id>...   # what agents changed, in sessions, to review or undo
pad trash · pad trash restore <id|view> · pad trash purge <id|view>   # Trash: pad rm and pad views rm keep things there 30 days
pad share <id> [--preview | --renew | --embeds --links] · pad unshare <id> · pad shares   # a read-only link anyone can open without signing in
pad files [--note <id>] · pad files add <path>... [--note <id>] [--alt "what it shows"] · pad files get <id> [path|-]   # images and files in notes
pad export [file] [--query q] [--tag x] [--parent id] [--no-history] [--deleted] · pad import [file]   # an archive as JSON: notes with their history, views, pins; import skips ids that already exist
pad backups [run]   # your scheduled backups, newest first; `run` snapshots all accounts (admin only)
pad status · pad login <url> [--token-stdin] · pad logout
pad agent add <name>... [--scope <scope>] · pad agent list · pad agent remove <name>... · pad mcp [--agent <name> | --token-file <path>]   # coding agents, and the MCP server they start
```

API summary for agents: `GET /llms.txt`; full contract: `GET /openapi.json`.

## Docs

- [docs/self-hosting.md](docs/self-hosting.md) — run it on your machine, a server or Railway + Cloudflare, and connect clients.
- [docs/architecture.md](docs/architecture.md) — the API-first rule and how it's enforced, routes, error codes, migrations, tooling.
- [docs/http.md](docs/http.md) — HTTP standards the API follows and its documented exceptions, kept in step with `/openapi.json`.
- [docs/design-system.md](docs/design-system.md) — the PWA's workspace frame and busy-workspace patterns (tokens, colors, scales and limits live in [.agents/skills/design/SKILL.md](.agents/skills/design/SKILL.md)).
- [docs/design-components.md](docs/design-components.md) — deep specification of `shared/ui/components/` controls and the dev workbench (selection table and contracts live in [.agents/skills/design-components/SKILL.md](.agents/skills/design-components/SKILL.md)).
- [docs/deployment.md](docs/deployment.md) — configuration, running, Railway + Cloudflare (Alchemy IaC + the Dockerfile).
- [docs/export-format.md](docs/export-format.md) — the export archive: its format, versions and what an import does with it.
- [docs/backups.md](docs/backups.md) — the scheduled per-account backups to a bucket, how long they are kept, and how to restore one or all accounts.
- [docs/storage.md](docs/storage.md) — the bucket that holds backups and the files of notes: its settings, and when a file nothing uses is deleted.
- [docs/effect.md](docs/effect.md) — why everything but the PWA is written with Effect, and the decisions behind it.
- [docs/clients.md](docs/clients.md) — what each client (the PWA, `pad`, MCP, connected apps like Raycast, and `pad-view` blocks) can do, connecting an app, and why where one can't.
- [docs/agents.md](docs/agents.md) — `pad agent add <name>` for Claude Code, Codex, OpenCode or Antigravity, what it writes, the narrow sign-in each agent gets (and how to widen it for tidying up or sharing), what any agent needs, and testing the CLI locally.
- [docs/tokens.md](docs/tokens.md) — credentials for clients and apps: the narrowest scopes, `401` vs `403`, where a token may and may not live, revoking one.
- [docs/remote-mcp.md](docs/remote-mcp.md) — the MCP server over HTTP for hosted clients (Claude's connectors, ChatGPT…): what a client needs, `PAD_OAUTH_REDIRECTS`, and its OAuth.
- [docs/releases.md](docs/releases.md) — how a release is made, what its version means, installing and updating `pad`, and moving between versions.
- [.agents/skills/](.agents/skills/) — workflow runbooks for people and agents ([ship-change](.agents/skills/ship-change/SKILL.md), [create-issue](.agents/skills/create-issue/SKILL.md), [risky-change](.agents/skills/risky-change/SKILL.md), [screenshots](.agents/skills/screenshots/SKILL.md), [prototype](.agents/skills/prototype/SKILL.md), [design-audit](.agents/skills/design-audit/SKILL.md), [dependencies](.agents/skills/dependencies/SKILL.md)).

## Contributing and license

See [CONTRIBUTING.md](CONTRIBUTING.md). Released under the [MIT License](LICENSE).
