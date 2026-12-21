---
name: code-review
description: Review a branch diff for real bugs, security/access gaps, data-loss risks, and missing tests before opening or merging a PR. Use when reviewing a change or PR in my-scratchpad.
---

# Code review

Review the diff (`git diff origin/main...HEAD`, or the base branch of a stack) for issues that actually matter — skip style nitpicks that `bun lint`/`bun fmt`/`knip` already catch.

1. **Correctness & edge cases:** logic bugs, null/empty/missing-row paths, race conditions, missing `sql.withTransaction` on check-then-write, off-by-one/timezone bugs.
2. **Data & security:** unscoped queries (e.g. missing `deleted_at IS NULL` or `owner_id` filter), cross-account leaks/writes (including admin tokens, ETags, exports, imports, and backups), missing/too-broad route scopes, leaked secrets/tokens, `If-Match`/`updated_at` handling, destructive deletes or non-additive migrations, and assumptions that only the operator/`owner` account exists (in migrations, backups, or rehearsals).
3. **Contracts & parity:** API error codes from `src/shared/errors.ts`, `openapi.ts` / client / MCP parity (or a `docs/clients.md` exception), byte-for-byte note bodies.
4. **Tests:** does a test fail without the fix and cover the risky path? Any missing law test for stateful/algebraic code?
5. **Report clearly:** list findings ordered by severity with `file:line`, what breaks, and the minimal fix. Fix real bugs on the branch when asked, re-run `bun run test:unit && bun run lint`, and note what changed in `## Notes`. Leave "nice to have" ideas out of the diff (no speculative issues).
