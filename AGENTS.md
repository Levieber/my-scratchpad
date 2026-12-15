# Scratchpad

Guidance for anyone working in this repository: a person or any AI agent. `CLAUDE.md` only imports this file.

API-first scratchpad shared by a person and their agents. Bun, React 19, SQLite (FTS5), MCP. The PWA is styled with Tailwind v4 utilities and shadcn components (Base UI): see "Styling the PWA" in `docs/architecture.md`.

## Commands

```bash
bun run dev          # server + PWA with HMR on :7777
bun run test         # full test suite in parallel (unit, API, MCP, architecture and browser e2e)
bun run test:unit    # everything except test/e2e/, in parallel (quick local loop)
bun run test:e2e     # browser e2e tests in parallel with shared PWA build & Chrome (needs Chrome); ~2 min locally, so
                     # run the files of the area you touched (`bun test test/e2e/<file>`) while working, the whole once before the PR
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

- The HTTP API is the only way in: clients never import anything under `src/server/` at runtime. New capabilities land in the API first (route, `server/docs/openapi.ts`, test), then in the clients. `test/architecture.test.ts` enforces the boundaries.
- The HTTP API follows HTTP's standards ([docs/http.md](docs/http.md)); a deliberate departure is a row there saying why, checked by `test/http.test.ts`.
- Every client (the PWA, `pad`, MCP) has the same features through the same logic: what decides something lives on the server or in `src/shared/`, never once per client. A deliberate difference is a row in [docs/clients.md](docs/clients.md) saying why; one that isn't written there is a bug.
- API errors are `{ error: <code from src/shared/errors.ts>, message }`. Add a code rather than inventing a string.
- Schema changes append a migration to `src/server/storage/migrations.ts`. Never edit one that has shipped.
- Import by alias, never `../`: `@/` is `src/`, `@integrations/` is `integrations/`, `@test/` is `test/`; `./` only for a sibling in the same folder. Effect modules by path (`effect/Effect`, not `effect`). Both are checked by `test/architecture.test.ts`.
- The version in `package.json` (and `.release-please-manifest.json`) is bumped only by the release pull request, never by hand ([docs/releases.md](docs/releases.md#changing-the-version)); a PR title is also its changelog line.
- Comments explain a decision; don't narrate the code.
- Comments, test names and docs stand alone and are timeless: no issue or pull request numbers (the history links them).
- Never push `main`: it deploys to Railway. Push a branch or open a PR only when the user asks, or when implementing an issue under [docs/implementing.md](docs/implementing.md).
- Changes that could lose data or break the deploy (migrations, deletes, the export, access, the deploy itself) follow [docs/risky-changes.md](docs/risky-changes.md): migrations only add, a fresh export first, the maintainer merges.
- Docs and skills hold what every session needs: rules, contracts, decisions. Measurements and the story of a change go in its PR, its issue or the scratchpad.

## Skills

Area-specific guidance lives in project skills (`.agents/skills/`; `.claude/skills` links there for Claude Code). Each condenses a document in `docs/`; when a change alters what a skill says, update both. An agent without skills support reads the `SKILL.md` or its source document when the table below says to.

| Skill             | Use it when                                                                                                | Source document                                                   |
| ----------------- | ---------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| `architecture`    | adding endpoints/commands/tools, errors, migrations, writing Effect code, lint, a boundary fails           | `docs/architecture.md`, `docs/effect.md`, `docs/design-system.md` |
| `design`          | adding or auditing a screen, list, toolbar, header or control: screen sizes, keyboard, states, names       | `docs/design-system.md`                                           |
| `deployment`      | env vars, config, start/build scripts, Railway                                                             | `docs/deployment.md`                                              |
| `screenshots`     | a PR changes what the PWA shows (screenshots in its description), or the README's screenshots need redoing | `docs/screenshots.md`                                             |
| `create-issue`    | writing or filing an issue, or splitting work into a series                                                | `docs/issues.md`                                                  |
| `implement-issue` | taking an issue (or the next `ready` one) from branch to merged PR                                         | `docs/implementing.md`                                            |
| `risky-change`    | a migration, deletes, the export, access, or the deploy                                                    | `docs/risky-changes.md`                                           |
| `dependencies`    | adding, removing or upgrading a dependency, reviewing a Dependabot PR, bumping Bun                         | `docs/dependencies.md`                                            |

The coding agents' integration (`bun run setup`, its adapters, what any agent needs) is described in `docs/agents.md`; remote MCP clients (the MCP server over HTTP, `src/mcp-http.ts`, its OAuth and `PAD_OAUTH_REDIRECTS`) in `docs/remote-mcp.md`. `README.md` is a short index for people; put detail in `docs/`.

## Vendored Repositories

This project vendors external repositories under @repos/

- Use vendored repositories as read-only reference material when working with related libraries
- Prefer examples and patterns from the vendored source code over generated guesses or web search results
- Do not edit files under @repos/ unless explicitly asked
- Do not import from @repos/ - application code should continue importing from normal package dependencies

When writing Effect code, inspect @repos/effect/ for examples of idiomatic usage, tests, module structure, and API design. Treat it as the source of truth for Effect patterns.
