---
name: create-issue
description: Write a GitHub issue for my-scratchpad when one is genuinely needed (bugs needing investigation or agreed implementation plans). Use only when the user asks to open, file, or plan an issue.
---

# Create an issue

## When to open one (and when not to)

Open an issue for **bug reports needing investigation** or **agreed implementation plans** (multi-step, cross-session, series, or handed-off work).

Do **not** open one for direct/small follow-up PRs, undecided ideas (keep those as notes), or minor deferred friction (mention it in the PR instead).

## Steps

1. **Check context.** Run `gh issue list --state all --search "<words>"` to avoid duplicates, and read the real files the issue touches.
2. **Settle open choices.** Ask the user about any behavior, data shape, or scope decision before drafting. Leave unanswered choices marked `needs-decision` (not `ready`).
3. **Draft outside the repo** (e.g. `/tmp/issue-draft.md`), sized as one issue = one PR:
   - **Title**: plain-language outcome (no `feat:`/`fix:` prefix).
   - **Sections**: `## Objective` (1–2 sentences), `## Context` (paths / repro steps), `## Done when` (testable `- [ ]` items; bugs start with a failing test; new capabilities list API + clients), `## Decisions` (settled choices, deferred scope — link existing issues rather than filing speculative ones, migration/risk notes covering all accounts, not only the operator's).
   - Optional: `## Prototype` (PWA sketches; don't run `bun run pr:assets --folder issue-prototypes` until approved).
   - Dependencies: end with `---` and `Part of a planned series, in build order: #a → #b` (one line per series).
4. **Confirm & create.** Ask the user for priority (`P1`–`P3`) and milestone, show the full draft + labels (`enhancement`/`bug`/`documentation`, `ready` or `needs-decision`), and run `gh issue create --title "…" --body-file <file> --label …` only after approval.
