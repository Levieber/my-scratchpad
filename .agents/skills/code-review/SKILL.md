---
name: code-review
description: Review a branch diff or PR for real bugs, access gaps, data loss, broken contracts, and missing tests, proving each finding before reporting it. Use before opening or merging a non-trivial PR, or when asked to review.
---

# Code review

Find what would hurt someone if merged. `bun lint`, `bun fmt` and `knip` cover style.

1. **Know the intent:** read the issue or PR text, then `git diff --stat origin/main...HEAD` (or the stack's base). Anything the intent doesn't explain is a finding or a question. Then go through `## Done when` line by line: what is missing, half done, or done differently from what was asked?
2. **Read around the diff:** each changed function whole, and its callers (`git grep -n "<name>"`). Read the removed lines as closely as the added ones: what did they guard?
3. **Look for**, in this order:
   - **Data loss or leaks:** a query without `owner_id` or `deleted_at IS NULL`; a write without `sql.withTransaction` after a check; `If-Match` ignored; a delete that can't be undone; a migration that isn't additive or assumes one account ([risky-change](../risky-change/SKILL.md)).
   - **Wrong results:** empty, missing, one and many; the first and last page; time zones and month ends; two requests at once; an answer that arrives late; a failed request half way.
   - **Broken contracts:** an error code not in `src/shared/domain/errors.ts`; a route missing from `openapi.ts` or from a client without a reason in `contracts/clients.toml`; a note body changed by a save; an older `pad` against the new server; a comment, doc or skill the change makes wrong ([writing-docs](../writing-docs/SKILL.md)).
   - **Tests that prove nothing:** undo the fix (`git stash` is shared between worktrees, so edit and restore the lines) and run the new test: it must fail. Stateful or algebraic code has a `law()`.
   - **Code that will be hard to change**, as a suggestion and never a must-fix. A rule of this repository wins over any of these:
     - a name that hides what the thing does;
     - the same logic in two places, or the same `switch` on one type repeated;
     - values that always travel together without a type of their own, or a bare string that stands for a domain idea;
     - one change that edits many files, or one file edited for unrelated reasons;
     - a function that works mostly on another module's data, or only passes the call along;
     - an option or a layer nothing needs yet.

     [codebase-design](../codebase-design/SKILL.md) says when a different shape is worth it.
4. **Run `bun run checklist`** and answer each question it asks of the files in the diff (`--base=<branch>` in a stack). Load [security](../security/SKILL.md) for routes, access, sharing, rendering or logs; [performance](../performance/SKILL.md) for queries, polling, long lists or the PWA's imports; [design-audit](../design-audit/SKILL.md) for screens.
5. **Prove each finding:** write the input and the wrong result, and run it: a failing test, a request to a throwaway server, a line that can be followed by hand. Drop what you can't show, or ask it as a question. Then look for the same mistake elsewhere in the diff.
6. **Report**, worst first: `file:line`, what goes wrong and for whom, the smallest fix. Separate **must fix** (a person is hurt, or a contract breaks) from **worth fixing**; list what is only hard to change apart from both, and leave out taste. With no findings, say what you checked and what you didn't.
7. **Fix when asked:** a failing test first, then the fix, then `bun run test:unit && bun run lint` and the touched e2e files. Note it in `## Notes`.

_The check against the request and the list of code that is hard to change are adapted from `code-review` in [mattpocock/skills](https://github.com/mattpocock/skills) (MIT, © 2026 Matt Pocock)._
