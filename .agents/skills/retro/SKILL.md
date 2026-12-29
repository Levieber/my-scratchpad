---
name: retro
description: Look back at a piece of work and suggest what would have made it go better, such as a check, a clearer skill or a missing command. Use when the user asks for a retro or what to improve, and at the end of a change that cost time, such as a correction, a CI failure or a command that failed twice.
---

# Retro

Improve what the next agent works with, not this session's code. Change nothing until the user picks.

1. **Read what happened,** in this session or the one the user names: the messages, the commands that failed or were repeated, the review comments, the CI runs. Work from those, not from memory.
2. **Name the skills that were loaded,** and those that should have been. For one that was missed, what in the request should have led to it?
3. **Find where it cost something,** and quote the moment:
   - a mistake that the user, a reviewer or CI had to catch;
   - a fact that took long to find, or that the user had to repeat;
   - guidance that was wrong, missing, not followed, or changed nothing;
   - a command that was slow, or printed far more than was needed;
   - something that couldn't be seen, such as a log, a screen or production's state.
4. **Pick the strongest fix that fits.** First look for one that exists and didn't run or wasn't found: repairing it comes before adding another.
   1. A test, a type, a lint rule or a CI job, for anything a machine can tell.
   2. An item in `checklists/`, when it takes judgement and depends on which files changed.
   3. A line in the skill, at the step where it was needed. A link to somewhere else isn't a fix.
   4. A line in `AGENTS.md`, only for what every change needs, since every session pays to read it.
   5. The user's own instructions or scratchpad, for what is their preference.
5. **Look for what to remove:** a rule that a check already holds, a fact with two homes, a step nobody follows.
6. **Report at most three,** the costliest first: what happened, the fix, and the file it goes in. What happened once and cost little isn't a finding. None is a fine answer.
7. **When the user picks,** load `writing-docs`, make the change in a pull request of its own, and show that a new check fails on the original mistake.

_Adapted from `retro` in [mattpocock/skills](https://github.com/mattpocock/skills) (MIT, © 2026 Matt Pocock)._
