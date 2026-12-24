---
name: simplify
description: Make changed code smaller and clearer without changing what it does, once its tests pass. Use before committing code (not docs or tests alone), or when a diff feels larger than its purpose.
---

# Simplify

Only the lines this branch changed (`git diff origin/main...HEAD`, or the stack's base, plus what isn't committed). Start from passing tests, so a failure is yours.

1. **Delete first:** what nothing calls, a flag or option with one value, a fallback for a case that can't happen, code for later, an edit nobody asked for, a comment that repeats the line.
2. **Reuse:** for each new helper, search for one that exists (`git grep -n "<verb or noun>" src/modules src/shared src/server src/web/lib src/web/components/shell`), then the platform's and Bun's own. Extract a shared one at the third copy, or at the second when both must change together.
3. **Flatten:** inline a wrapper used once, return early instead of nesting, replace a chain of conditions with a lookup, derive a value instead of keeping it in state, let one place decide.
4. **Name:** a name that needs its comment is the wrong name. Split a function when the parts have names of their own, not to make it short.
5. **Leave alone** what looks redundant and isn't: an `owner_id` or `ALIVE` filter, a transaction, a scope, an error code, an `aria-*` name, a `pending` state, a comment that says why. Read `git log -S '<text>'` before removing a guard. Never loosen an assertion or remove a covered case.
6. **Stop** when the next edit only moves code, needs explaining, or reaches outside the branch: that is a change of its own.
7. **Verify:** `bun run test:unit && bun run lint`, plus the touched e2e files. The diff should be smaller; if it isn't, say what got clearer, or undo it. Mention what matters in `## Notes`.
