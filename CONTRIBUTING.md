# Contributing

Thanks for helping. This page takes you from a clone to a pull request. [README.md](README.md) says what the app is for and how to run one.

## Setup

You need [Bun](https://bun.sh), in the version `packageManager` in `package.json` names or a newer patch, and Chrome for the browser tests. Bun does everything here: there is no npm, Jest, Vite or Express.

```sh
bun install
PAD_DB="$(mktemp -d)/pad.db" bun run dev   # the server and the app, reloading as you save
```

Open <http://127.0.0.1:7777> and enter the setup token that the server printed. `PAD_DB` gives it an empty database that you can throw away: without it, the server opens the one an installed Scratchpad uses on your computer. Any other `PAD_*` setting in your shell counts too, such as a port in `PAD_PORT`.

Every other command is in [AGENTS.md](AGENTS.md#commands), which is for people as much as for agents.

### `pad` and agents, from the source

```sh
bun run pad login http://127.0.0.1:7777    # once; approve it in the browser
bun run pad add "a try"                    # the command line program, against that server
bun run pad --built agent list             # the same, compiled as people get it
bun run setup --agent codex                # connect a real agent on your computer to this checkout
bun run setup --uninstall                  # and take that away
```

`bun run pad` has a home of its own, `.dev-home/`: it never reads your sign-in, your agents or your shell's `PAD_*` settings. Delete the folder to start over. To try a command without a browser, on two accounts that already have notes, use `bun run rehearse` and then `bun run rehearse pad <command>`. `bun run setup` does change your own agent's configuration, and keeps a copy of each file beside it.

To use your build as your `pad`, run `bun run build:pad` and link `dist/pad` into a folder on your `PATH`. Build it again after changing or pulling code.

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

| To change                | Read                                                                                    |
| ------------------------ | --------------------------------------------------------------------------------------- |
| Anything on the server   | [architecture](docs/architecture.md): where code goes, errors, migrations, tests        |
| The API, sign-in, tokens | [HTTP standards](docs/http.md)                                                          |
| Effect code              | [why Effect, and how](docs/effect.md)                                                   |
| A screen                 | [the design](docs/design.md)                                                            |
| `pad`, MCP, an app       | [how the clients work](docs/clients.md), and what [each can do](contracts/clients.toml) |
| Formulas                 | [their limits and API](docs/formulas.md)                                                |
| Files or backups         | [storage](docs/storage.md)                                                              |
| Deploys or settings      | [deployment](docs/deployment.md)                                                        |
| What a release holds     | [releases](docs/releases.md)                                                            |

## Make a change

1. **Start from an issue** for anything large, so that you don't build what won't be merged. A small fix needs none.
2. **Branch from `main`.** A pull request does one thing, small enough to review at once: about 400 changed lines is where to look for a place to split it.
3. **Write a test that fails first.** It sits under `test/` where the code sits under `src/`.
4. **Build the API first, then the clients:** a route, its entry in `src/modules/docs/server/api/openapi.ts` and its test, then the PWA, `pad`, MCP and Raycast. A client that goes without has its reason in `contracts/clients.toml`.
5. **Update what describes it** in the same pull request: a comment, a page in `docs/`, or the app's own documentation in `src/modules/docs/server/manual/`, which is in English and Portuguese. When an English page changes, a test fails until someone reviews the Portuguese one, and the comment above that test says how to mark it.

### Rules that apply to every change

- **API first.** Clients talk to the HTTP API, and never import a `server/` or `storage/` folder at runtime.
- **Imports by alias.** Never `../`: `@/` is `src/`, `@integrations/` is `integrations/`, `@test/` is `test/`, `./` is for a sibling. Effect modules by path (`effect/Effect`), never a barrel.
- **Errors are codes.** Responses are `{ error, message }`, with a code from `src/shared/domain/errors.ts`. Add a code rather than inventing a string.
- **One account never reaches another's data.** Every query, cache, export and link is limited to its owner, for an admin too.
- **Comments say why,** in the present, without dates or our own issue numbers. What another project's bug makes us do links its issue. Don't narrate the code.
- **A new dependency needs a reason** that what we have can't answer, agreed in the issue first. Versions are exact.

### A change that could lose data

Other people keep their notes on servers that run this code. A change to migrations, deleting, import and export, backups, accounts, sign-in or the deploy has to be one that can be undone:

- **Migrations only add.** Append one to `src/app/storage/migrations.ts`. Never edit one that has shipped, and never drop, rename or rewrite what is saved: the version before must still run on the new database.
- **Rehearse it.** `bun run rehearse --from main` starts a throwaway server with two accounts and data. In another terminal, `bun run rehearse on branch` runs your version on the same data, and `bun run rehearse on main` goes back. Compare what `bun run rehearse pad export --deleted -` prints at each step, then run `bun run rehearse stop`.
- **Say it in the pull request,** under `## Risk`: what could go wrong, what the rehearsal showed, and how to go back.

## Before opening a pull request

```sh
bun run test:unit && bun run lint
bun test test/e2e/<file>    # the browser tests of the area you changed; CI runs them all
bun run checklist
```

The last one prints what no test can tell, for the files you changed: security, performance, screens, and the parts of the documents that name those files. Say in the pull request how you checked each one, or why it doesn't apply.

`bun run lint:fix` fixes formatting and what the linter can fix itself. Fix findings rather than disabling rules. If you changed `.infra/`, the `Dockerfile`, a shell script or a workflow, run `bun run lint:iac` or `bun run lint:actions` too: `mise install` gets their tools.

**The title is the changelog's line:** `<type>(<scope>): <what changes, in lower case, no full stop>`, such as `fix(web): keep the cursor where it was after a save`. Use `feat`, `fix` or `perf` when someone who uses the app, `pad` or the API notices, and `docs`, `test`, `ci`, `build`, `chore` or `refactor` when nobody does. The scope is the part that changed, as [the changelog](CHANGELOG.md) names it. Put `!` before the colon when someone's data, script or habit breaks. [Releases](docs/releases.md#release-notes-beyond-the-title) says how to tell them what to do.

**The description** follows `.github/PULL_REQUEST_TEMPLATE.md`. Write it for someone who wasn't there, and say what you didn't try.

**A change to a screen** carries pictures of it before and after, on a phone and on a computer, with made-up notes. Take them by hand, or with `bun scripts/screenshots.ts <scenario.ts> <out-dir>`, whose fields are described in `scripts/screenshots.ts`.

Leave `version` in `package.json` alone: [the release does it](docs/releases.md#changing-the-version). The maintainer merges, and every merge to `main` is deployed.

## Reporting a problem

Open an issue with what you did, what you expected and what happened. For a security problem, don't put details in a public issue; contact the maintainer privately first.

An idea or a planned change is an issue too: what someone can do once it is done, what exists today, and a "Done when" list that can be checked. How many pull requests it takes is decided while building it.

## License

By contributing you agree that your contribution is released under the [MIT License](LICENSE).
