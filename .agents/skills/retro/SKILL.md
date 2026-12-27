---
name: retro
description: Look back at a session and suggest what would have made it go better, such as a check, a clearer skill or doc, a missing command. Use when the user asks for a retro, or what to improve after a piece of work.
---

# Retro

Improve what the next agent works with, not this session's code.

1. **Read what happened,** in this session or the one the user names: the messages, the commands that failed or were repeated, the review comments, the CI runs. Work from those, not from memory.
2. **Find where it cost something,** and quote the moment:
   - a mistake the user, a reviewer or CI had to catch;
   - a fact that took long to find, or that the user had to repeat;
   - an instruction that was wrong, was missed, or changed nothing;
   - a command that was slow, or printed far more than was needed;
   - something that couldn't be seen: a log, a screen, production's state.
3. **Pick the strongest fix that fits.** First look for one that exists and didn't run or wasn't found: repairing it comes before adding another.
   1. A test, a type, a lint rule or a CI job, for anything a machine can tell.
   2. A line in the skill for that step, or an item in `checklists/` when it takes judgement and depends on which files changed.
   3. A page in `docs/`, or a link from where the agent looked first.
   4. A line in `AGENTS.md`, only for a rule every change needs, since every session pays to read it.
   5. The user's own instructions or scratchpad, when it is their preference.
4. **Look for what to remove:** a rule a check already holds, a fact with two homes, a step nobody follows.
5. **Report** at most five, the costliest first: what happened, the fix, and the file it goes in. Something that happened once and cost little isn't a finding.
6. **Change nothing until the user picks.** Then follow [writing-docs](../writing-docs/SKILL.md), and show that a new check fails on the original mistake.

_Adapted from `retro` in [mattpocock/skills](https://github.com/mattpocock/skills) (MIT, © 2026 Matt Pocock)._
