---
name: create-issue
description: Write a GitHub issue for my-scratchpad in the repository's format (Objective, Context, Done when, Decisions, Prototype). Use when the user asks to open, file, write or plan an issue, to turn an idea or a bug into an issue, or to split work into a series of issues.
---

# Create an issue

The detail is in `docs/issues.md`. Update it in the same change when something here moves.

1. **Search** `gh issue list --state all --search "<words>"` and read the code the issue touches.
2. **Ask, don't assume.** Every choice that changes what the person gets (behaviour, data, what is left out, scope) is a question to the user, before drafting. What stays open after that makes the issue `needs-decision`.
3. **Size**: one issue, one pull request. Bigger work is a series, each issue shippable alone, with `Part of a planned series, in build order: #a → #b` after a `---`; an issue in several series has a line for each. A dependency on another issue always goes in such a line (even a series of two): the pick order follows those, whatever the milestones and priorities.
4. **Draft** in a file outside the repository:
   - Title: the outcome in plain words, no prefix.
   - `## Objective`: one or two sentences, what a person can do and why.
   - `## Context` (optional): terms and what exists today, with file paths.
   - `## Done when`: `- [ ]` items, each observable and testable. A new capability lists its API (method, path, input, answer) and which clients get it (PWA, `pad`, MCP). A change to something the README pictures (`docs/screenshots.md`) ends with a `**README:**` item naming the pictures to rebuild, or the new screen's picture.
   - `## Decisions`: settled choices with reasons; error codes from `src/shared/errors.ts`; "needs a migration" makes it a risky change (`docs/risky-changes.md`); "Depends on #N", also in a series line. What is left for later (here or while building) is filed and linked as `#N`, or written as not wanted.
   - `## Prototype`, only for PWA changes: **offer** to make one. If wanted: a sketch with made-up data (the `screenshots` skill), uploaded only after the user approves the draft, with `bun run pr:assets --folder issue-prototypes <png>...`; section starts "A sketch with sample data, not the final design.", each image with an italic caption.
   - A bug: Objective is what goes wrong and what should happen; Context has the steps; the first Done when is a test that fails today.
5. **Labels**: `enhancement` / `bug` / `documentation` (+ `accessibility`); a priority `P1`/`P2`/`P3` and a milestone (ask the user, don't pick them); `ready` only when nothing is left to decide, else `needs-decision`; `blocked` only for a wait no open issue tracks (access, a release outside the repo), never for another issue.
6. **Show the draft** (title, labels, body) and wait for the user's approval. Then `gh issue create --title "…" --body-file <file> --label …` and give the link.
