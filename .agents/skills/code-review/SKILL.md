---
name: code-review
description: Review a branch diff for real bugs, security/access gaps, data-loss risks, and missing tests before opening or merging a PR.
---

# Code review

Review `git diff origin/main...HEAD` (or stack base) for issues that matter — skip nitpicks caught by `bun lint`/`bun fmt`/`knip`.

1. **Correctness:** logic bugs, null/empty/missing rows, races, missing `sql.withTransaction`, off-by-one/timezone bugs.
2. **Data & security:** missing `deleted_at IS NULL`/`owner_id`, cross-account leaks/writes (admin tokens, ETags, exports, imports, backups), missing/broad scopes, leaked secrets, `If-Match`/`updated_at`, destructive deletes, non-additive migrations, `owner`-only assumptions.
3. **Contracts:** error codes from `src/shared/errors.ts`, `openapi.ts`/client/MCP/app (`integrations/apps/`, e.g. Raycast) parity (or `docs/clients.md` exception), byte-for-byte markdown bodies.
4. **Tests:** fails without the fix, covers risky path, `law()` test for stateful/algebraic code.
5. **Report:** order by severity (`file:line`, impact, minimal fix). Fix real bugs when asked, re-run `bun run test:unit && bun run lint`, note changes in `## Notes`. Skip speculative "nice to have"s.
