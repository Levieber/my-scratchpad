# Contributing

Thanks for helping. The short version: keep the API as the only way in, and keep every change tested. [README.md](README.md) says what the app is for and how to run one.

## Setup

```sh
bun install
bun run dev          # http://127.0.0.1:7777 with HMR
bun run pad ls       # the CLI from source against it, in a home of its own
```

Everything else you can run is in [AGENTS.md](AGENTS.md#commands), which is for people as much as for agents.

Trying `pad`, setting up agents with it, and connecting a real agent to the source: [Testing the CLI locally](docs/agents.md#testing-the-cli-locally).

Bun is the only toolchain: no Node, npm, Jest, Vite or Express. Use the version `packageManager` in `package.json` names, or a newer patch. Adding or upgrading a dependency: see [.agents/skills/dependencies/SKILL.md](.agents/skills/dependencies/SKILL.md).

## How it fits together

One HTTP API is the source of truth, and every client is a thin layer over it:

```
                ┌──────────── Bun server (src/server.ts) ────────────┐
 PWA (React) ──▶│ /api/notes …   /openapi.json   /llms.txt           │──▶ SQLite + FTS5
 pad CLI ──────▶│ Bearer token, or the PWA's session cookie          │    (local file or
 MCP (Claude) ─▶│ every note records who wrote it, and where from    │     Railway volume)
 curl / agents ▶└────────────────────────────────────────────────────┘
```

It is written with Bun (runtime, bundler, tests, SQLite), Effect 4 (HTTP, SQL, config, CLI, MCP) and React 19 for the PWA; oxlint, oxfmt and knip check it.

| To change              | Read                                                                                       |
| ---------------------- | ------------------------------------------------------------------------------------------ |
| Anything on the server | [architecture](docs/architecture.md): where code goes, routes, errors, migrations          |
| The API                | [HTTP standards](docs/http.md), and what [each client](contracts/clients.toml) can do      |
| Effect code            | [why Effect, and how](docs/effect.md)                                                      |
| A screen               | [the design system](docs/design-system.md) and [its components](docs/design-components.md) |
| Sign-in or tokens      | [credentials](docs/tokens.md)                                                              |
| Deploys or settings    | [deployment](docs/deployment.md)                                                           |
| Clients                | [how they work](docs/clients.md)                                                           |
| What a release holds   | [releases](docs/releases.md)                                                               |

Step-by-step guides for common work are in [.agents/skills/](.agents/skills/), for people and agents alike.

## Before opening a pull request

```sh
bun test && bun run lint
bun run checklist
```

The last one prints what no test can tell, for the files you changed: security, performance and screens. Say in the pull request how you checked each one, or why it doesn't apply.

`bun run lint:fix` fixes formatting and what oxlint can fix itself. Fix findings rather than disabling rules.

A pull request that changes what the PWA shows carries screenshots in its description: see [.agents/skills/screenshots/SKILL.md](.agents/skills/screenshots/SKILL.md).

## Rules that apply to every change

- **API first.** Clients (PWA, CLI, MCP) talk to the HTTP API and never import a `server/` or `storage/` folder at runtime. A new capability lands as a route, an `openapi.ts` entry and a test, and only then in the clients. `test/architecture.test.ts` enforces the boundaries.
- **Imports by alias.** Never `../`: `@/` is `src/`, `@integrations/` is `integrations/`, `@test/` is `test/`, `./` is for a sibling. Effect modules by path (`effect/Effect`), never a barrel. See [docs/effect.md](docs/effect.md) for how Effect is used here.
- **Errors are codes.** Responses are `{ error: <code from src/shared/domain/errors.ts>, message }`; add a code rather than inventing a string.
- **Migrations are append-only.** A schema change adds a migration to `src/app/storage/migrations.ts`; never edit one that has shipped or remove data ([.agents/skills/risky-change/SKILL.md](.agents/skills/risky-change/SKILL.md)).
- **Comments explain a decision.** Don't narrate the code.
- **Docs move with the code.** When a change makes a doc in `docs/` or a skill in `.agents/skills/` wrong, update it in the same pull request. Docs hold rules, contracts and decisions; measurements and the story of a change belong in its pull request.

Issues follow [.agents/skills/create-issue/SKILL.md](.agents/skills/create-issue/SKILL.md); taking a change to a merged pull request, [.agents/skills/ship-change/SKILL.md](.agents/skills/ship-change/SKILL.md).

## Reporting a problem

Open an issue with what you did, what you expected and what happened. For a security problem, don't put details in a public issue; contact the maintainer privately first.

## License

By contributing you agree that your contribution is released under the [MIT License](LICENSE).
