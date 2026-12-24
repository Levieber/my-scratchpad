# Contributing

Thanks for helping. The short version: keep the API as the only way in, and keep every change tested.

## Setup

```sh
bun install
bun run dev          # http://127.0.0.1:7777 with HMR
bun run pad ls       # the CLI from source against it, in a home of its own
```

Trying `pad`, setting up agents with it, and connecting a real agent to the source: [Testing the CLI locally](docs/agents.md#testing-the-cli-locally).

Bun is the only toolchain: no Node, npm, Jest, Vite or Express. Use the version `packageManager` in `package.json` names, or a newer patch. Adding or upgrading a dependency: see [.agents/skills/dependencies/SKILL.md](.agents/skills/dependencies/SKILL.md).

## Before opening a pull request

```sh
bun test && bun run lint
```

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
