---
name: performance
description: Measure and fix the cost of a change — slow queries, missing indexes, work per row, polling, bundle size, renders, server memory. Use when a change adds a query, a polled read, a dependency of the PWA, a long list, or a background job, or when something is reported slow.
---

# Performance

Measure, change one thing, measure again. Without a number that got better, keep the simpler code.

1. **Set the baseline:** run `bun run measure` (`scripts/measure.ts`: reads on a busy workspace, then the PWA's size) in a worktree of `origin/main` and in yours, one after the other, on an idle machine; pass the paths you touched (`bun run measure "/api/notes?q=%23task"`). Repeat both: a difference smaller than the one between two runs of the same code is noise.
2. **Find the cause where the change is:** run `bun run checklist performance` (`checklists/performance.toml`), which prints what to measure for the files you changed, and what usually fixes it. A query's plan:

```sh
# The plan, on an empty database with the real schema (start the server once with PAD_DB=<file> to make it).
bun -e 'import { Database } from "bun:sqlite"; const [db, sql] = process.argv.slice(-2); console.table(new Database(db).query(`EXPLAIN QUERY PLAN ${sql}`).all())' <file> "SELECT …"
```

3. **Fix the largest cost first, and only that.** Remove work before caching it: a cache needs an owner (`owner_id` in its key), a limit, and a rule for when it is wrong.
4. **Keep it:** hold the cause with a test that doesn't depend on the clock (the number of queries, a `304`, what is in a chunk). A time limit in a test fails on a busy machine.
5. **Report** in the PR: the command, before and after, and the machine's noise. Title it `perf(<scope>): …` only when a person would notice.
