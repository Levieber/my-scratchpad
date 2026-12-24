---
name: diagnose
description: Find the cause of a bug or a flaky test, from one command that fails because of it to a fix with a regression test. Use when something is reported broken, wrong or throwing, or a test fails now and then. For something slow, use performance.
---

# Diagnose

Reading code for a theory before the bug can be reproduced is the usual way to fix the wrong thing.

1. **Make one command that fails because of this bug,** and run it. It must show the symptom that was reported, not another failure nearby. In order of preference:
   - a test: `bun test <file> -t "<name>"`, with `testServer` or `testStore`, or `test/e2e/` for the browser;
   - `curl` or `bun run pad` against `bun run dev`;
   - a `law()` over random histories, when the wrong result only comes sometimes;
   - `git bisect run <command>`, when it used to work.

   From production, start at the request id in the error, or `bun run logs:summary --since=7d` (`docs/deployment.md`). Keep tokens and note text out of what you show or save.

2. **Make it quick and steady:** fix the clock, the seed and the ports. For a flaky test, raise the failure rate instead (`bun test <file> --rerun-each=50`, or alongside the whole suite) until a fix can be told from luck.
3. **Shrink it:** take away one input or step at a time and rerun, until removing anything makes it pass.
4. **List three to five causes, likeliest first,** each with a prediction: "if it is X, changing Y makes it pass". Drop any without one. Show the list to the user, and go on without waiting.
5. **Test one prediction at a time.** Mark each temporary log with one prefix, such as `[DEBUG-a4f2]`, so a search finds them all.
6. **Fix it:** the shrunk case becomes a failing test where the real caller enters, then the fix makes it pass. A test that can't be written there is a finding about the design ([codebase-design](../codebase-design/SKILL.md)): report it.
7. **Look for the same mistake elsewhere,** then rerun the first command on the original case.
8. **Clean up:** search for the prefix, delete the throwaway files, and say in the pull request what the cause was.

**Can't reproduce it?** Stop and say what you tried and what would help: a log line, a screen recording ([videos](../videos/SKILL.md)), or a temporary log in production. Don't ship a guess as a fix.

_Adapted from `diagnosing-bugs` in [mattpocock/skills](https://github.com/mattpocock/skills) (MIT, © 2026 Matt Pocock)._
