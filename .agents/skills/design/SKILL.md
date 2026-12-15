---
name: design
description: Designing or reviewing a screen of the my-scratchpad PWA, its layout at every screen size, keyboard use, states and copy. Use before adding or changing a screen, list, toolbar, header, control or the PWA's styling; when auditing the UI for gaps at small or large sizes; or when a design check (styles, contrast, names, patterns) fails.
---

# Design

The repo's decisions are in `docs/design-system.md`; read the sections that touch the change (frame, "Choosing a component", Screen sizes, Focus). The outside rules below come from Vercel's Web Interface Guidelines (`vercel-labs/web-interface-guidelines`, `command.md`) and Anthropic's `frontend-design` skill (`anthropics/skills`), kept where they don't contradict the doc; where they do, the doc wins. Update both when something here moves.

## Build

- A screen is a `Page` in the `Workspace` frame and imports only `components/shell/` (never `components/ui/` or `@base-ui/react`); no color, radius, text size or focus style of its own; Tailwind utilities, palette tokens, `lucide-react` icons. `test/web/styles.test.ts` and `test/architecture.test.ts` enforce it.
- **Plan, then build** (Anthropic): name the screen's one primary action, its states and what it must never move, check them against the doc's patterns, then write it. Boldness is spent in one place; the rest stays quiet. Copy is design: active voice, a specific button label ("Save view", not "Continue"), and an error that says what to do next.
- Lay out at 320 px first, widen at `wide:` (721 px); fold, don't squeeze.
- Plan every state: empty, loading, error, one row, a very long title, many rows, an agent's note, offline.

## Audit a screen

Look at it, don't guess: `bun run screenshots:busy` (`dist/busy-screenshots/`) or a scenario from the `screenshots` skill, and open every PNG. Then go through:

**Layout and content**

- 320, 390, 721, 1280, 1920, 2560 px; no sideways scroll (but a board's own), nothing clipped, no awkward empty margin, no content stretched past what is readable.
- Text containers handle short, average and very long content: truncate, clamp or `wrap-anywhere`; flex children that truncate have `min-w-0`. A unit that must stay whole ("just now", "10 MB", `1/2`, a shortcut) is `whitespace-nowrap` or uses a non-breaking space.
- Numbers that line up or change are `tabular-nums`; the ellipsis is `…`, and a loading state ends with it ("Saving…").
- Empty states render something, never a broken box for an empty string or list.
- Long lists load or virtualize past ~50 rows; no layout reads (`getBoundingClientRect`…) during render.

**Controls and keyboard**

- A button for an action and a link (`<a>`) for navigation, never a `div`/`span` with a click handler; links keep Ctrl/middle-click.
- Every control is reachable by keyboard with a visible `:focus-visible` ring (the `focus-ring*` utilities; never remove an outline without a replacement); a sticky header or overlay must not cover the focused element; Escape closes what opened; focus lands somewhere sensible after an action.
- Icon-only controls have an accessible name (and a tooltip), decorative icons `aria-hidden`; no two controls in a row share a name.
- Targets ≥ 24 px, fields ≥ 16 px (iOS zooms below); zoom is never disabled.
- Buttons and links show hover, active and focus states more prominent than at rest; a hover-only affordance sits behind `desktop-mouse:`.
- A destructive action asks for confirmation or can be undone; a gesture (drag, swipe) has a click and keyboard alternative.
- State a person would want back lives in the URL (filters, tabs, the open item) so it deep-links.

**Forms**

- Every field has a label; the right `type`/`inputmode`; paste is never blocked; a label click focuses its field; errors show inline by the field and the first one takes focus; a submit stays enabled until the request starts, with a spinner while it runs; leaving unsaved changes warns.

**Motion and theme**

- Animate `transform` and `opacity` only, never `transition: all`; honor `prefers-reduced-motion`; animations are interruptible.
- Light and dark; text contrast ≥ 4.5:1, control edges, states and the focus ring ≥ 3:1 (`test/e2e/contrast.test.ts`); `color-scheme` and `theme-color` follow the theme.

**Words**

- Every sentence through `t` in both languages; dates and numbers through `Intl` (`locale` from `lib/lang.ts`), never hardcoded formats; what a person wrote, tags and code stay as they are.

## When a gap shows

Fix it with a test that fails first (e2e at the size where it showed, in `test/e2e/`), or file it as its own issue when it needs a decision or is large. A visual change is looked at again after the fix, and its screenshots go in the PR; a PR that changes what the PWA shows is not auto-merged.

```bash
bun test test/web/styles.test.ts test/web/design-layer.test.tsx
bun run test:e2e   # contrast, names, patterns, layout, focus
```
