# Effect

Everything outside the PWA is written with [Effect](https://effect.website) 4. To write it well, read the copy of its guides and source in `repos/effect/`, from `LLMS.md`: it is of the version in use, and the web may not be. Don't edit that copy or import from it.

## Why

The compiler checks what would otherwise be written by hand each time:

- **Failures are in the type.** A handler that forgets what the store can answer doesn't compile.
- **What a function needs is given to it.** A test gives it a database in memory, a clock it moves or other settings, without touching `process.env`.
- **One schema checks each thing that comes in,** such as a request, an imported file or a tool's arguments, and is its TypeScript type.
- **Work that takes long has a time limit,** and stopping the server closes the database.
- **A wrong setting stops the start,** with the reason.

## Decisions

**`HttpRouter`, not `HttpApi`.** `HttpApi` would give the API's description and a typed client from one definition, but its errors, its status codes and its way of reading a body aren't this API's, and every client depends on ours. It is worth another look if that contract may ever change.

**Each path is one route,** which chooses by method and answers the others with `405` and `Allow`, instead of depending on how the router orders them.

**Our own migrator.** Effect's keeps numbers in a table of its own, and this database already records names.

**A failure of SQL is a defect.** It means that the database is broken, and no caller can do better than `500 internal`. So the store's types have only what can really be answered.

**A check and its write are in one transaction,** since requests run at the same time. `test/app/server/api.test.ts` races them.

**A client doesn't check answers.** `pad` and the server are often of different versions, and a field that one doesn't know must not become a failure. Requests, rows and imports are checked.

**Messages about a wrong field are ours,** as one line that says what the field takes, and not Effect's.

**The PWA has no Effect,** which would only make it larger. One value imported from a file with a schema brings all of Schema into the page, so what the page needs is in a file without Effect. `test/app/ui/bundle.test.ts` looks for it in what is built.

**Import a module by its path,** as in `import * as Effect from "effect/Effect"`. From `"effect"`, Bun loads all of them at each start.

**Tests stay on `bun test`,** without `@effect/vitest`. `test/support.ts` gives each one the parts that production has.

## Living with it

- **`pad` is compiled ahead of time,** since loading every module at each start is slow when an agent calls it many times.
- **Some modules are marked unstable** (`http`, `cli`, `ai`), so the version is exact, and `repos/effect/` follows it ([repos/README.md](../repos/README.md)).
- **Text that starts with `-` comes after `--`** in `pad`, as in `pad append <id> -- "- [ ] item"`.
