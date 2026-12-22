# Vendored source

`repos/effect/` is a copy of [Effect](https://github.com/Effect-TS/effect) at the release this repository uses, for people and agents to read: its guides, its source and its tests say how the installed version works, where a search or a model's memory may describe another. Nothing here is imported, built, linted or tested by us.

- **Read:** start at `effect/LLMS.md` and `effect/ai-docs/`, then `effect/packages/effect/src/<Module>.ts`; `effect/packages/effect/test/` shows each module in use. Effect 3 code found elsewhere: `effect/MIGRATION.md`.
- **Don't edit it.** The next refresh replaces the folder.
- **Refresh:** `bun run vendor:effect` after adding, removing or upgrading `effect` or an `@effect/*` package (`@effect/opentelemetry`, say), committed in the same pull request. It downloads that release's tag and keeps the guides, the packages `package.json` names and the `@effect/*` ones those depend on, so there is no list to edit. `test/dependencies.test.ts` fails while `effect/VERSION` and `package.json` differ.
- **No manifests or lockfiles.** GitHub reads any it finds as this repository's own dependencies, and Dependabot opens pull requests for them. The same test refuses them.
