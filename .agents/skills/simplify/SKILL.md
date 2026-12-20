---
name: simplify
description: Simplify changed code for reuse, clarity, and minimal diff without changing behavior. Use after tests pass on a branch or PR to cut unnecessary complexity before review.
---

# Simplify

Trim the diff (`git diff origin/main...HEAD`, or the base branch of a stack) after tests pass. Preserve exact behavior — never refactor unrelated files.

1. **Reuse:** replace duplicated helpers or hand-rolled logic with an existing utility in `src/shared/`, `src/server/`, or `src/web/lib/`.
2. **Remove indirection:** inline single-use wrappers, dead branches, unnecessary flags, speculative options, and overly clever abstractions where plain code is clearer.
3. **Tighten scope:** revert unrequested edits, drop leftover comments that narrate the code, and split a function only when it makes the change noticeably easier to read.
4. **Keep tests honest:** never weaken assertions or delete real coverage; simplify repetitive test setup only if failures stay obvious.
5. **Verify:** re-run `bun run test:unit && bun run lint` (plus any touched e2e files) after edits. Summarize only meaningful simplifications in `## Notes`.
