---
name: performance
description: Make any part of this project faster or lighter, with numbers to show it, such as a screen, typing, a search, a command, an agent's tool, a job, the server, the tests, what the app downloads or the memory it takes. Use when any of these is slow, large or heavy, or when asked to improve one; and also when a change adds a query, something polled, a long list, a background job or code the app loads at first, even if nothing is slow yet.
---

# Performance

**Measure, change one thing, measure again.** If the number didn't get better, take the change out: the simpler code stays. A cause read from the code, without a number, is a guess.

## 1. Say what is slow, for whom

Write one line: **who waits, for what, with how much data, and how long is fine.** "Someone with 5,000 notes waits 3 s for the list of broken links; under 100 ms is fine." Without a target from the request, use these:

- **A press or a key** shows its result within 200 ms, and a page its main content within 2.5 s, for three visits out of four, on a phone ([Web Vitals](https://web.dev/articles/vitals)).
- **Everything else** costs no more than on `main`, and doesn't grow faster than what the person asked to see.

Don't know which part is slow? In production, `bun run logs:summary --since=7d` lists the slow routes, tools and jobs. It only reads the log.

## 2. Measure before you change anything

Make one command that shows the problem, and keep what it prints. Building something new? Measure `main` now, and the change once it works. Choose by what is short, not by what is easy to measure:

| What is short                        | How to measure it                                                                                                                           |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Time to answer, on the server        | `bun run measure "/api/notes?q=%23task"`: time and bytes. With `--grow`, on more and more notes too                                         |
| Time to show, in the app             | `bun run test:quick`: see "In a browser"                                                                                                    |
| Processor                            | `bun --cpu-prof-md --cpu-prof-dir=dist/profiles <script>`: the functions that used it, largest first                                        |
| Memory                               | `bun --heap-prof-md --heap-prof-dir=dist/profiles <script>`: what is still held at the end. In production, the container's `memory.current` |
| What the app downloads               | `bun run measure`: the size at first and in all, and the heaviest files at first                                                            |
| `pad`, an agent's tools, jobs, tests | `bun run checklist performance --all` says what to do for each                                                                              |

A slow answer can be any of them: a fast query, and then half a second of processor making the answer. When the time isn't where you looked, look at the next one.

**Use enough data.** Made-up workspaces are small, and what is slow grows. `bun run measure --grow <path>` reads a small workspace, one with ten times as much, and then the same beside another account with as much. `--notes=20000` sets how many notes are added, `--each=1000` how many files, shared links, deleted notes and the like, and `--accounts=5` how many accounts. When the cost comes from something the workspace doesn't have, add it in `test/e2e/busy-account.ts`, and keep it: the pictures then show it too.

**See the same workspace.** `bun run screenshots:busy` takes the same `--notes`, `--each` and `--like`, so what was slow to answer can be looked at, and what looks wrong can be measured.

**Is it slow only for the person?** Ask them to run `pad export - | bun run measure --describe` in a terminal of their own. It prints only numbers: how many notes, how long, and how many tags, links and tasks each has. Pass them on with `--grow --like='<what it printed>'`, and the made-up notes have that shape. Don't run the export yourself, and don't ask for the notes.

**Compare like with like.** Measure `main` in a worktree of its own (`git worktree add --detach .worktrees/measure-main origin/main`, then `bun install` there) and your branch in yours: the same command, one after the other. Run each twice. A difference smaller than the one between two runs of the same code is noise.

**A busy computer spoils every time you measure,** and the same key press can take 30 ms or 1,000. `bun run measure` and `bun run test:quick` warn when it is busy. For anything else, look at `top` first. In a virtual machine, such as WSL, none of them sees what runs outside it, so no warning isn't proof: two runs that disagree are a busy computer too.

- **Start nothing beside a measurement:** no tests, build, server, second agent or measurement of the other branch. Wait for what you started before.
- **Busy with something that isn't yours?** Don't stop it. Ask the user, or go on with what a busy computer doesn't change: how many queries, their plans, bytes, and what renders.
- **Can't get it quiet?** Take turns, `main`, yours, `main`, yours, at least three times each, and compare the medians. Say in the report that it was busy. If the ranges overlap, you don't know which is faster: say that.

## 3. Find the cause

`bun run checklist performance` (`--base=<branch>` in a stack) asks what fits the files you changed: what to try, and what usually fixes it. It is where to start, not the end. List the likely causes, say what number each would change, and test one at a time.

Look where the measurement points:

- **Time to answer:** a query for each row, or one that reads far more rows than it answers with ("In the database" below). Waiting for one thing after another when they could go together.
- **Processor:** the same work for every row, key press or poll, such as parsing the same text again, sorting inside a loop, or making an answer that didn't change.
- **Memory:** a whole file or every note held at once instead of a part at a time. Something that is added to and never cleared: a cache with no limit, a listener, an object URL. Run it 20 times: memory that keeps growing is held by something.
- **What the app shows:** state kept high up, so that one key redraws the page. Rows drawn past the screen. A placeholder that stays up longer than its wait.
- **What the app downloads:** a library for one function, or code for a screen that isn't open.
- **Anywhere:** work that nobody sees, such as fields the reader doesn't use.

## 4. Make it cheaper

Take the largest cost first, and only that one. Prefer the first of these that is enough:

1. **Don't do it,** or do it once instead of once per row.
2. **Do less:** a limit, fewer fields, only what changed.
3. **Do it later,** when someone opens it.
4. **Do it a better way:** a `Map` instead of a search in a loop, a part at a time instead of all in memory, a built-in instead of a library, an index in the database. An index slows every write, and it is a migration: load `risky-change` now.
5. **Keep the result.** A cache is the last choice, because it can be wrong: it needs whose data it is in its key, a limit, and what clears it.

**Watch what you pay with.** Less time often costs memory, and a smaller download costs a wait later. Measure that one too.

**What it answers stays the same.** Before you rewrite a query, have a test with the cases that are easy to lose: none, two that tie, upper and lower case, one in the trash, and another account's. **Never drop the account's filter to save time.**

In the app, move state down to the component that uses it before memoizing. Memoize only what a measurement shows: it doesn't make the first render faster ([React](https://react.dev/reference/react/useMemo)).

## 5. Keep it that way

1. **Measure again** with the command from step 2, twice.
2. **Hold the cause with a test that doesn't read the clock,** since a time limit fails on a busy machine. Count the queries for 10 rows and for 100, count how often the costly function runs, expect a `304`, check that a row isn't drawn again, or look at which file a module ends up in.
3. **Put the slow code back and see that test fail.** Don't skip this: a test of the answer alone passes with the slow code too.

## 6. Report

In the pull request: the command, before and after, how much two runs of the same code differ, and the amount of data. **Every number comes from a run:** never write an estimate as if it were measured, and one without `main`'s beside it says nothing. Say what you tried that didn't help, and what you didn't measure. Its title is `perf(<scope>): …` only when a person would notice. Remove the worktree you made for `main`.

## In a browser

`bun run test:quick` runs `test/e2e/quick.test.ts`: the app as it ships, on a busy workspace, with the processor slowed to stand for a phone. It types in the search and prints how long each event took to show its result.

1. **Change the part marked "Change this"** to the action you are looking at, and run it twice.
2. **To see what renders,** put a `console.count("<component>")` in each suspect: it is printed too. Take them out after.
3. **Take your change to that file back** before you commit: `git restore test/e2e/quick.test.ts`. It measures and checks nothing, so what you fixed is held by a test of its own (step 5 above).

Don't time the development build: it is slower, and renders twice on purpose.

## In the database

**A query inside a loop is the first suspect.** Each is quick alone, and there is one for every note:

```ts
// Wrong: 2,000 cards, 2,001 queries
const cards = yield * store.cards(ownerId);
for (const card of cards) card.folder = yield * store.folder(ownerId, card.folder_id);

// Right: two, however many cards
const cards = yield * store.cards(ownerId);
const ids = cards.map((card) => card.folder_id);
const folders = yield * store.foldersById(ownerId, ids);
for (const card of cards) card.folder = folders.get(card.folder_id);
```

**Then a query that reads too many rows.** Its plan says so. `bun run measure --grow <path>` prints the plan of each query a route runs, and how many times it ran. For one that no route runs yet, this uses the real tables, empty, and reads nobody's data:

```sh
bun -e '
import { Database } from "bun:sqlite";
import { MIGRATIONS } from "./src/app/storage/migrations";
const db = new Database(":memory:");
for (const { statements } of MIGRATIONS) for (const s of statements) db.run(s);
for (const { detail } of db.query("EXPLAIN QUERY PLAN " + process.argv.at(-1)).all()) console.log(detail);
' "SELECT id FROM notes WHERE owner_id = ? ORDER BY updated_at DESC"
```

The database is SQLite, and [its plans](https://www.sqlite.org/eqp.html) read like this:

- **`SCAN`** goes through the whole table, every account's rows included. On one that grows, it needs an index. On `json_each` or a list of values it is only that list.
- **`SEARCH … USING INDEX`** reads the rows that match what is in the brackets. With only `owner_id=?` there, that is still every row of the account.
- **`USE TEMP B-TREE`** sorts or groups all the matching rows before the first is answered, even with a `LIMIT`. An index in that order avoids it.
- **`CORRELATED SCALAR SUBQUERY`** runs once for each row: fine when it is a `SEARCH` by id over a page of rows, and not over a whole account.

A plan has no times and no counts. It says why something is slow, and the measurement says whether it matters.
