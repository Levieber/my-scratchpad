# Effect

Everything outside the PWA is written with [Effect](https://effect.website) 4 (`effect`, `@effect/platform-bun`, `@effect/sql-sqlite-bun`). For idiomatic usage, read the vendored source in `repos/effect/` (start at `LLMS.md` and `ai-docs/`), not the web. It is a read-only reference: don't edit it, and don't import from it (the code imports the normal packages).

## Why

Effect gives one mechanism, checked by the compiler, for what would otherwise be written by hand each time:

- **Failures in the type** (`Effect<A, E, R>`): a handler that forgets a store outcome doesn't compile, since `guard` (`server/resource.ts`) lists every failure it maps to a response.
- **Dependencies as services provided by layers**: tests provide an in-memory store, a `TestClock` or a `ConfigProvider` instead of mutating `process.env`.
- **Schema at every boundary**: one schema validates the API body, the import file and the MCP tool's input, and the TypeScript type derives from it.
- **Structured concurrency**: timeouts, and a shutdown that closes the database on SIGINT/SIGTERM.
- **Config that fails loudly**: a malformed value stops startup with the reason; tokens are `Redacted`.

`effect` carries no runtime dependencies of its own, keeping the dependency tree minimal.

## Decisions

**`HttpRouter`, not `HttpApi`.** `HttpApi` would derive `/openapi.json` and a typed client from one definition, but its defaults don't produce this API's contract: `{ error, message }` bodies with our codes, `invalidJson` vs `invalidBody`, `text/plain` bodies taken as the note, `405` with `Allow`, `If-Match`/`ETag`. Every client depends on that contract, and `HttpRouter` keeps it byte for byte. `HttpApi` is the next step if the contract is ever allowed to move.

**One `*` route per path.** Each path is one route that dispatches on the method and answers the others with `405` + `Allow` (`resource()`), rather than relying on how the router ranks per-method routes against `*`.

**Our migrator, not `effect/sql`'s.** `Migrator` keeps numeric ids in its own table; this database records string ids (`0001.notes`) in `schema_migrations`.

**SQL failures are defects.** A `SqlError` means the database is broken and no caller can do better than `internal`. The store turns them into defects (`run` in `server/storage/sql.ts`), so its signatures list only domain outcomes; the server logs a defect and answers `500 internal`.

**Check-then-write in a transaction.** Requests run as concurrent fibers, so If-Match, append and create-with-id check and write in one `sql.withTransaction`, which holds the single connection. `test/server/api.test.ts` races parallel appends and If-Match writes to hold it.

**Responses aren't decoded.** The client trusts response shapes (typed, not validated): the CLI and the deployed server are often different versions, and a field one side doesn't know must not become a failure. Requests, rows and imports are decoded.

**Validation messages are ours.** Schema names the innermost failure (`Expected string at ["tags"][0]`); `inputProblem` maps it to the field's one-line rule (`tags must be an array of strings`), for the API's errors and `pad import`.

**The PWA has no Effect.** Its state is React's and TanStack Query's, and the outbox is already explicit; Effect would only grow the bundle. `test/architecture.test.ts` keeps `web/` from importing it, and `test/web/bundle.test.ts` checks the built bundle, since one runtime value taken from a Schema module (`shared/domain.ts`) pulls Schema in with it: such a value lives in a module without Effect (`shared/ids.ts`).

**Modules by path, never a barrel.** `import { Effect } from "effect"` loads every module Effect has, because Bun doesn't tree-shake at runtime; `import * as Effect from "effect/Effect"` loads one. The architecture test refuses barrels.

**Tests stay on `bun test`.** No `@effect/vitest`: `test/support.ts` builds the production layers into a `ManagedRuntime` per test and runs effects with `runPromise`; time is a `TestClock` the test moves.

## Living with it

- **Startup.** Run from source, Bun transpiles every module on each run, which a tight loop of `pad` calls feels. So `pad` is compiled ahead of time (`bun run build:pad`), and must be rebuilt after a code change ([agents.md](agents.md)).
- **A young major.** Some modules (`http`, `cli`, `ai`) are marked unstable; versions are pinned exactly, and `repos/effect` follows the release in use ([`.agents/skills/dependencies/SKILL.md`](../.agents/skills/dependencies/SKILL.md)).
- **The CLI's parser.** Text starting with `-` needs `--` (`pad append <id> -- "- [ ] item"`, `pad ls -- -#log`). `pad --help` lists Effect's own flags too.

## Where to go next

- `HttpApi` for a generated `/openapi.json` and a typed client, if the contract may move.
- Decode responses in the client if client and server versions ever move in lockstep.
- Spans (`Effect.fn("name")` on the request path, an OpenTelemetry exporter) if the logs stop being enough.
