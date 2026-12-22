---
name: performance
description: Measure and fix the cost of a change — slow queries, missing indexes, work per row, polling, bundle size, renders, server memory. Use when a change adds a query, a polled read, a dependency of the PWA, a long list, or a background job, or when something is reported slow.
---

# Performance

Measure, change one thing, measure again. Without a number that got better, keep the simpler code.

1. **Set the baseline:** run `bun run measure` (`scripts/measure.ts`: reads on a busy workspace, then the PWA's size) in a worktree of `origin/main` and in yours, one after the other, on an idle machine; pass the paths you touched (`bun run measure "/api/notes?q=%23task"`). Repeat both: a difference smaller than the one between two runs of the same code is noise.
2. **Find the cause where the change is:**

| Touched                | Check                                                                                                 | Fix                                                                                                                                                        |
| ---------------------- | ----------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A query                | Its plan (below): `SCAN notes` or `USE TEMP B-TREE` on a table that grows                             | An index that starts with `owner_id`, in a new migration ([risky-change](../risky-change/SKILL.md)); each index also slows every write                     |
| A loop over rows       | A query inside it: count them for 10 notes and for 100                                                | One query for all the rows (`IN`, a join), or one pass over rows already read                                                                              |
| A list or search route | Rows and bytes answered; bodies sent where a title is enough                                          | `limit`, fewer fields                                                                                                                                      |
| A polled read          | The answer to the same request with its `ETag`: `304`, and no work before it                          | The per-user version check the other polled collections use; `refetchInterval: POLL_MS`, never a shorter one                                               |
| The PWA's imports      | "at first" in `bun run measure`; `test/web/bundle.test.ts`                                            | Load what opens later as its own chunk; take a value from a module without Effect ([docs/effect.md](../../../docs/effect.md)); a built-in before a library |
| A screen               | It with the busy workspace (`bun run screenshots:busy`): typing, scrolling and opening stay immediate | Move state down to what uses it; show a page of rows, then more on scroll; memoize only what a measurement shows                                           |
| Startup (`pad`)        | `time ./dist/pad --version` after `bun run build:pad`                                                 | Import by path, never a barrel; import what one command needs inside it                                                                                    |
| Server memory          | The container's `memory.current`, not the process's RSS                                               | No second process; stream exports; nothing kept per request                                                                                                |
| Tests or CI            | `bun test <file>`; the slowest in `test/timings.json`                                                 | Wait for a condition, not a time; share the server and browser. Never fewer checks                                                                         |

```sh
# The plan, on an empty database with the real schema (start the server once with PAD_DB=<file> to make it).
bun -e 'import { Database } from "bun:sqlite"; const [db, sql] = process.argv.slice(-2); console.table(new Database(db).query(`EXPLAIN QUERY PLAN ${sql}`).all())' <file> "SELECT …"
```

3. **Fix the largest cost first, and only that.** Remove work before caching it: a cache needs an owner (`owner_id` in its key), a limit, and a rule for when it is wrong.
4. **Keep it:** hold the cause with a test that doesn't depend on the clock (the number of queries, a `304`, what is in a chunk). A time limit in a test fails on a busy machine.
5. **Report** in the PR: the command, before and after, and the machine's noise. Title it `perf(<scope>): …` only when a person would notice.
