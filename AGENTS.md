# Scratchpad

Guidance for anyone working in this repository: a person or any AI agent. `CLAUDE.md` only imports this file.

API-first scratchpad shared by a person and their agents. Bun, React 19, SQLite (FTS5), MCP; the PWA is Tailwind v4 and shadcn on Base UI.

## Commands

```bash
bun run dev          # server + PWA with HMR on :7777
bun run test         # full test suite in parallel (unit, API, MCP, architecture and browser e2e)
bun run test:unit    # everything except test/e2e/, in parallel (quick local loop)
bun run test:e2e     # browser e2e tests in parallel with a shared PWA build (needs Chrome); locally prefer the area's
                     # files (`bun test test/e2e/<file>`): CI runs the whole suite; E2E_BROWSER=firefox or webkit
                     # runs the tests where browsers differ (docs/architecture.md)
bun run test:changed # only tests affected by git changes (fast check between edits)
bun run test:quick   # time the app in use in a slowed browser: change test/e2e/quick.test.ts to what you look at, and
                     # don't commit that
bun test <file>      # single test file directly (self-contained, no wrapper needed)
bun run lint         # bun lint (rules and types) + bun fmt + knip   (bun run lint:fix to fix)
bun run lint:iac     # .infra/, the Dockerfile and shell scripts      (tools from mise.toml)
bun run lint:actions # the GitHub workflows: actionlint + zizmor      (tools from mise.toml)
bun run pad <args>   # the CLI from source against `bun run dev`, in a home of its own (.dev-home/); --built first: compiled
bun run rehearse     # a throwaway server to try a risky change on: two accounts with data, a `pad` of its own, `main`'s version
                     # and the branch's on the same data; nothing of yours reaches it, and it deletes everything when it ends
bun run setup --agent <name>  # wire a real coding agent to this checkout (CONTRIBUTING.md)
bun run build:pad    # compile dist/pad; nothing puts it on the PATH (link it yourself to use it as your `pad`)
bun run build:settings # write the settings page and .env.example from src/config/settings.ts, after changing it
bun run build:raycast # the Raycast extension as its Store takes it, in dist/raycast-store/ (docs/clients.md); needs Node
bun run checklist [<theme>] # what to check by judgement in the files you changed: security, performance, screens, documents
bun run measure [<path>...]  # time API reads on a busy workspace and size the PWA, to compare with `main`; with --grow,
                     # each path's queries and their plans, in a small workspace, one ten times as large, and beside other accounts;
                     # --notes=<n> and --each=<n> size it, and --like=<shape> makes its notes like someone's (--describe)
bun run logs:summary --since=<7d>  # slow and failing routes, tools and jobs in production's log (docs/deployment.md)
bun run vendor:effect  # refresh repos/effect/, the copy of Effect's guides and source to read, after changing an Effect package
bun run build:icons  # re-render the PWA icons (public/*.png) from the SVGs; needs Chrome
bun run build:screenshots  # re-render the README's screenshots (docs/images/); needs Chrome
bun run screenshots:busy [<name>...]  # every page of a busy workspace, to look at (dist/busy-screenshots/), or only the pictures
                     # whose names start with one of those; --notes, --each and --like size it, as in `measure`; needs Chrome
bun run pr:artifact <pr> <file.md|file.html>  # publish a report, diagram or page in the PR's Artifacts tab
bun run prototype:page <name>...  # sketches as one HTML page to click, for `pr:artifact` (dist/prototypes/)
bun run upload:images --issue <n> <png>...  # put an issue's screenshots on the `assets` branch, print their Markdown
```

Bun is the toolchain: `bun`, `bun test`, `bun install`, `bunx`. No Node, npm, Jest, Vite, dotenv, express or better-sqlite3.

## Rules that apply to every change

- The HTTP API is the only way in. A capability lands in the API first (route, `src/modules/docs/server/api/openapi.ts`, test), then in every client (the PWA, `pad`, MCP, and connected apps like Raycast under `integrations/apps/`) through the same logic, which lives on the server, in `src/modules/<subject>/domain/` or in `src/shared/`; a deliberate difference is an entry in [contracts/clients.toml](contracts/clients.toml), and one that isn't written there is a bug.
- Prefer what works across runtimes (browsers, Node.js, Bun, `workerd`), systems and tools: a web standard before `Bun.*`. What only one has is fine when it is better, in one place, with a test of what it promises.
- API errors are `{ error: <code from src/shared/domain/errors.ts>, message }`: add a code, never invent a string.
- Schema changes append a migration to `src/app/storage/migrations.ts`; never edit one that has shipped. Changes that could lose data, leak across accounts, or break the deploy (migrations, deletes, account isolation, the export, access, the deploy itself) are risky changes ([risky-change](.agents/skills/risky-change/SKILL.md)): account for **all accounts**, not only the operator's, and the maintainer merges them.
- The version in `package.json` is bumped only by the release pull request ([docs/releases.md](docs/releases.md#changing-the-version)); a PR title is also its changelog line.
- Comments, docs and test names say _why_, in the present tense, and stand alone: no issue or PR numbers of ours, dates, or "legacy"/"previous" wording, and nothing that restates the code. Update what describes a change on the same branch. Before you write or change any of these, or a skill or a checklist, load [writing-docs](.agents/skills/writing-docs/SKILL.md).
- Never push `main`: it deploys to Railway. Push a branch or open a PR only when the user asks, or when implementing an issue ([ship-change](.agents/skills/ship-change/SKILL.md)).
- Before a pull request, load the `check-change` skill (`writing-docs` for documentation or guidelines alone; for tests alone, only its part about tests). In any review, your own tool's included, run `bun run checklist` and answer each question: how it was checked, or why it doesn't apply.
- When the code and a guideline (this file, a skill, a checklist) disagree, new code follows the guideline, and you report the difference. Don't copy the code beside it, and don't fix that code in the same change unless asked.
- One home per fact, by who reads it: the app's documentation (`src/modules/docs/server/manual/`) for whoever uses or runs it, `docs/` for developers, `.agents/skills/` for how to do a kind of work (`.claude/skills` symlinks there), `checklists/` for what to check, `contracts/` for promises a test compares with the code, and the PR, issue or scratchpad for measurements and the story of a change.
