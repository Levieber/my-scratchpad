---
name: simplify
description: Simplify changed code for reuse, clarity, and minimal diff without changing behavior after tests pass.
---

# Simplify

Trim `git diff origin/main...HEAD` (or stack base) after tests pass; preserve behavior, skip unrelated files.

1. **Reuse:** swap duplicated/hand-rolled logic for existing `src/shared/`, `src/server/`, or `src/web/lib/` helpers.
2. **Cut indirection:** inline single-use wrappers, dead branches, unused flags, speculative options, and over-clever abstractions.
3. **Tighten scope:** revert unrequested edits, drop narrating comments, split functions only when clearer.
4. **Keep tests honest:** never weaken assertions or delete real coverage; simplify setup only if failures stay obvious.
5. **Verify:** re-run `bun run test:unit && bun run lint` (+ touched e2e); summarize meaningful simplifications in `## Notes`.
