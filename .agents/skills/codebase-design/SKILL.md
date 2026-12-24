---
name: codebase-design
description: Decide what a module hides, where its interface goes, and whether a split or merge is worth it. Use when splitting a large file, extracting or merging modules, planning a refactor, or when code is hard to test through its interface. For where files go and what may import what, use architecture.
---

# Codebase design

Aim for **deep modules**: much behaviour behind a small interface, tested through that interface. Callers learn little, and a change stays in one place.

- **Interface:** everything a caller must know: the types, and also the order of calls, the errors, what is written in the same transaction, and what is slow.
- **Shallow:** the interface is nearly as hard to learn as what it hides.
- **Seam:** a place where behaviour can be swapped without editing there, such as `Bucket` in `src/modules/data/server/backups.ts`, which is S3 in production and memory in tests.

## Look for friction

1. **Start where changes happen:** `git log --since="3 months ago" --name-only --format= -- src | sort | uniq -c | sort -rn | head -30`. A big file nobody changes can wait.
2. **Follow one concept through the code.** Note where it takes many small files to understand, where the same few values travel together, where one change edits many places, and where a test has to reach past the interface.
3. **Imagine deleting the module.** If its complexity disappears, it only passed calls along: inline it. If it comes back in every caller, it earns its place.

## Choose the shape

- **Size alone is no reason to split.** Split when each part has a name of its own and a caller that needs only that part. Two halves that call each other's internals are one module.
- **One implementation needs no seam.** Add one when a second exists; a test's stand-in counts when the real thing is outside our control (a bucket, the network, the clock).
- **SQLite is not outside our control:** test through `testStore` or `testServer`, never a pretend store.
- **Prefer** fewer functions, fewer parameters, values returned over effects hidden, and dependencies passed in over created inside.
- **For an interface many callers will use,** sketch two that really differ, write one real caller of each, and keep the one whose caller reads simpler.

## Change it

1. The behaviour has tests at the interface that stays; if not, write them first and see them pass on the old code.
2. Move without changing behaviour, in a pull request of its own. A bug found on the way gets a separate one.
3. Delete the tests of the inner parts that the interface's tests now cover, naming in the pull request which test covers each. Never drop a case.
4. A design kept on purpose, though it looks wrong, gets its reason in a comment or `docs/` ([writing-docs](../writing-docs/SKILL.md)), so the next review doesn't raise it again.

_Adapted from `codebase-design` and `improve-codebase-architecture` in [mattpocock/skills](https://github.com/mattpocock/skills) (MIT, © 2026 Matt Pocock)._
