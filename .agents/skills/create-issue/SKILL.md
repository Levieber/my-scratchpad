---
name: create-issue
description: Write a GitHub issue for my-scratchpad in the repository's format (Objective, Context, Done when, Decisions, Prototype). Use when the user asks to open, file, write or plan an issue, to turn an idea or a bug into an issue, or to split work into a series of issues.
---

# Create an issue

An issue is the contract its pull request is checked against — write it so someone with no memory of this conversation can build it without asking. Follow these steps in order; never file an issue without the user's explicit approval of the draft. Skeleton templates live in `.github/ISSUE_TEMPLATE/` (`gh issue create --body-file` ignores them, so the draft must include the sections below).

## Steps

1. **Search existing issues first.**
   - Run `gh issue list --state all --search "<words>"`. Extend or link an existing issue instead of opening a duplicate.

2. **Read the code it touches.**
   - Inspect the real files so `## Context` cites accurate paths and `## Decisions` fits the current codebase.

3. **Ask about every open choice before drafting.**
   - Never assume behavior, stored data shape, scope boundaries, or what is left out.
   - Ask the user to settle every choice that changes what a person gets. Anything left unanswered marks the issue `needs-decision` (not `ready`) and lists the open question explicitly.

4. **Size as one issue = one pull request.**
   - Split bigger work into a shippable series of issues.
   - Any dependency on another issue (even a series of two) goes after a `---` at the bottom on its own line:
     `Part of a planned series, in build order: #a → #b → …`
   - An issue belonging to multiple series gets one line per series (the pick order in `implement-issue` / `.github/issue-order.toml` follows these lines).
   - **Never leave deferred work in passing**: anything put off is either filed as its own issue and linked (`#N`) or explicitly written as not wanted.

5. **Offer a prototype for PWA changes.**
   - If the issue changes what the PWA shows, offer to build a prototype first (load the `prototype` skill).
   - Do **not** upload prototype images with `bun run pr:assets --folder issue-prototypes` until the user approves the draft and is ready to file (it pushes to the `assets` branch).

6. **Draft the issue in a file outside the repository** (e.g., scratch dir or `/tmp/issue-draft.md`).
   - **Title**: plain-language outcome as a user would ask for it (e.g., `"Due dates"`, `"Links that survive renames"`), no `feat:`/`fix:` prefix.
   - **Body sections in exact order**:
     - `## Objective` — 1–2 sentences: what a person can do once done, and why. (Bug: what goes wrong vs what should happen.)
     - `## Context` _(optional)_ — terms used and what exists today, with exact file paths. (Bug: concrete repro steps.)
     - `## Done when` — `- [ ]` checklist where every item is observable and testable on its own.
       - Bug: the **first** item is a test that fails today.
       - New capability: list the HTTP API (`METHOD /path`, inputs, response) and which clients get it (PWA, `pad`, MCP).
       - README pictures: nothing in CI notices stale README images; if the issue changes something shown in the README gallery (`screenshots` skill), end `Done when` with:
         `- [ ] **README:** the pictures this changes show it (<what changes>), rebuilt with \`bun run build:screenshots\` and their descriptions checked.`
         (Omit if no README picture shows the change.)
     - `## Decisions` — settled choices with reasons: where data lives, error codes from `src/shared/errors.ts`, whether a migration is needed (notes it is a risky change per `risky-change`), what is explicitly out of scope, and `Depends on #N` (also in a series line).
     - `## Prototype` _(optional, PWA changes)_ — start with `"A sketch with sample data, not the final design."` followed by each image and an italic caption.
     - `---` + series line(s), if applicable.

7. **Choose labels (ask for priority and milestone).**
   - Kind: `enhancement`, `bug`, or `documentation` (plus `accessibility` when applicable).
   - Priority (`P1`, `P2`, `P3`) and milestone: **ask the user**; do not invent them.
   - Readiness: `ready` only when zero choices remain open; otherwise `needs-decision`.
   - `blocked`: only for external waits not tracked by another issue (access, upstream release) — never for another repo issue.

8. **Show the full draft and wait for approval.**
   - Show title, labels, milestone, and full body to the user.
   - Only after approval: upload prototype PNGs if any (`bun run pr:assets --folder issue-prototypes <png>...`), paste the `<img>` lines into the draft, run:
     `gh issue create --title "…" --body-file <file> --label …`
   - Return the created issue URL.
