---
name: create-issue
description: Write a GitHub issue for bugs needing investigation or agreed implementation plans. Use only when asked to open, file, or plan an issue.
---

# Create an issue

Open only for **bugs needing investigation** or **agreed implementation plans** (multi-step, cross-session, series, or handed-off work). Skip for small/direct PRs, undecided ideas (notes), or minor deferred friction (PR note).

1. **Check context:** run `gh issue list --state all --search "<words>"` and read the touched files.
2. **Settle choices:** ask about open behavior, data shape, or scope decisions first (for several, offer to go through them: `grill`); mark unanswered items `needs-decision` (not `ready`).
3. **Draft outside repo** (e.g. `/tmp/issue-draft.md`), one issue = one outcome:
   - **Title:** plain-language outcome (no `feat:`/`fix:`).
   - **Sections:** `## Objective` (1–2 sentences), `## Context` (paths/repro), `## Done when` (testable `- [ ]`; bugs start with failing test; new capabilities list API + clients), `## Decisions` (settled choices, deferred scope linked to existing issues, all-account migration/risk notes).
   - **A look that isn't decided** is sketched when somebody starts on the issue. Say so in `## Decisions`, with what the sketch has to settle. The issue is `ready` without it.
   - Optional: `## Prototype`, when the user wants the look settled first: load `prototype`, and wait for approval before `bun run upload:images --issue <n> <png>...`.
   - **Never fix how many pull requests it takes,** or say that a part is one of its own: whoever builds it decides, once they see what is simple to review together. Parts show an order and what stands alone. Say only what must be live before something else, and why.
   - Series footer: `---` + `Part of a planned series, in build order: #a → #b` (one line per series).
4. **Confirm & create:** ask for priority (`P1`–`P3`) and milestone, show full draft + labels (`enhancement`/`bug`/`documentation`, `ready`/`needs-decision`/neither), then run `gh issue create --title "…" --body-file <file> --label …` only after approval.
   - **`ready`** is for what is settled and chosen for now: a bug, or an issue in an open milestone. A settled issue for later gets neither label, so `issue-order` stays short.
