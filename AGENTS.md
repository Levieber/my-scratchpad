# Scratchpad

Guidance for anyone working in this repository: a person or any AI agent. `CLAUDE.md` only imports this file.

API-first scratchpad shared by a person and their agents. Bun, React 19, SQLite (FTS5), MCP; the PWA is Tailwind v4 and shadcn on Base UI.

## Commands

```bash
bun run dev          # server + PWA with HMR on :7777
bun run test         # full test suite in parallel (unit, API, MCP, architecture and browser e2e)
bun run test:unit    # everything except test/e2e/, in parallel (quick local loop)
bun run test:e2e     # browser e2e tests in parallel with shared PWA build & Chrome (needs Chrome); slow: while working run the area's
                     # files (`bun test test/e2e/<file>`), the whole suite once before the PR
bun run test:changed # only tests affected by git changes (fast check between edits)
bun test <file>      # single test file directly (self-contained, no wrapper needed)
bun run lint         # oxlint (rules and types) + oxfmt + knip   (bun run lint:fix to fix)
bun run lint:iac     # .railway/, the Dockerfile and shell scripts   (tools from mise.toml)
bun run lint:actions # the GitHub workflows: actionlint + zizmor      (tools from mise.toml)
bun run setup --agent <name>  # user-scope wiring for a coding agent (integrations/agents/)
bun run build:pad    # recompile dist/pad (= ~/.local/bin/pad) after changing code
bun run build:icons  # re-render the PWA icons (public/*.png) from the SVGs; needs Chrome
bun run build:screenshots  # re-render the README's screenshots (docs/images/); needs Chrome
bun run screenshots:busy  # a busy workspace's screens, to look at (dist/busy-screenshots/); needs Chrome
bun run pr:assets <png>... # put a PR's screenshots on the `assets` branch, print their Markdown
```

Use Bun for everything: `bun`, `bun test`, `bun install`, `bunx`. No Node, npm, Jest, Vite, dotenv, express or better-sqlite3.

## Rules that apply to every change

- The HTTP API is the only way in. A capability lands in the API first (route, `server/docs/openapi.ts`, test), then in every client (the PWA, `pad`, MCP) through the same logic, which lives on the server or in `src/shared/`; a deliberate difference is a row in [docs/clients.md](docs/clients.md), and one that isn't written there is a bug. Boundaries, import aliases and the HTTP standards ([docs/http.md](docs/http.md)) are enforced by tests that say why they fail.
- API errors are `{ error: <code from src/shared/errors.ts>, message }`: add a code, never invent a string.
- Schema changes append a migration to `src/server/storage/migrations.ts`; never edit one that has shipped. Changes that could lose data or break the deploy (migrations, deletes, the export, access, the deploy itself) are risky changes ([docs/risky-changes.md](docs/risky-changes.md)): the maintainer merges them.
- The version in `package.json` is bumped only by the release pull request ([docs/releases.md](docs/releases.md#changing-the-version)); a PR title is also its changelog line.
- Comments explain a decision, not the code. Comments, test names and docs are timeless and stand alone: no issue or pull request numbers.
- Never push `main`: it deploys to Railway. Push a branch or open a PR only when the user asks, or when implementing an issue ([docs/implementing.md](docs/implementing.md)).
- Each fact lives in one place. `docs/` holds the detail, a skill says when to load it and which part to read, and this file holds only what every session needs. Measurements and the story of a change go in the PR, the issue or the scratchpad.

## Docs and skills

Detail is in `docs/` (see `README.md` for the list). Project skills in `.agents/skills/` (`.claude/skills` links there) load by their description and point to the doc to read; an agent without skills support reads the doc directly. When a change makes a doc or skill wrong, fix it on the same branch. The coding agents' integration is in `docs/agents.md`; remote MCP clients in `docs/remote-mcp.md`.

## Vendored Repositories

This project vendors external repositories under @repos/

- Use vendored repositories as read-only reference material when working with related libraries
- Prefer examples and patterns from the vendored source code over generated guesses or web search results
- Do not edit files under @repos/ unless explicitly asked
- Do not import from @repos/ - application code should continue importing from normal package dependencies

When writing Effect code, inspect @repos/effect/ for examples of idiomatic usage, tests, module structure, and API design. Treat it as the source of truth for Effect patterns.
