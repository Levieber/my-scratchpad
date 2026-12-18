---
name: design-audit
description: Pre-PR design, layout, responsive, and accessibility audit for any my-scratchpad PWA change. Use before opening a PR that changes what the PWA shows, when auditing a screen across viewports (320 px to 2560 px) and busy workspaces, or when fixing visual/layout/a11y regressions.
---

# Design audit

Audit every change to what the PWA shows **before** asking for review. **Never guess**: inspect rendered PNGs (`screenshots` skill) and fix every layout finding with a failing geometry test first (bounding boxes, `Range` rects, width sweep, or busy seed), or file an issue when a finding needs a decision or is large.

_(Rules adapt Vercel's Web Interface Guidelines and Anthropic's `frontend-design` skill where they fit Warm Notebook, keeping uppercase section labels, sentence-case copy, and `and` in place of `&`.)_

**Plan, then build.** Name the screen's single primary action, its states (empty, loading, error, one row, very long title, many rows, agent note, offline), and what must never move before writing code.

## 1. Check every required screen size and theme

Inspect light and dark (when colors change) across all applicable widths:

| Viewport (CSS px) | Stands for         | Catches first                                                     | Notes / checked by                                                 |
| ----------------- | ------------------ | ----------------------------------------------------------------- | ------------------------------------------------------------------ |
| `320 × 568`       | Smallest phone     | Sideways scroll, squeezed titles, controls failing to fold        | `layout.test.ts`, `layouts.test.ts`, drawer tests                  |
| `390 × 844`       | Common phone       | Real content lengths, rail drawer, `⋮` menu                       | Standard PR phone shot                                             |
| `720 / 721`       | `wide:` breakpoint | Drawer ↔ rail beside flip, header actions folding                 | `workspace.test.ts`; verify both sides when touching framing       |
| `1280 × 800`      | Reference laptop   | Rail beside page, single-row toolbar, column alignment            | Standard PR desktop shot (`app.open(1280)`)                        |
| `1920 × 1080`     | Desktop monitor    | Layouts failing to stretch or leaving empty margins beside rail   | Required when touching width/layout                                |
| `2560 × 1440`     | Large monitor      | Content artificially boxed instead of filling canvas (`scale: 1`) | Use `scale: 1`; add e2e width assertion (`workspace`, `note-page`) |

- **Busy workspace**: if touching navigation, lists, toolbars, layouts, headers, or Home, run `bun run screenshots:busy`, open every relevant PNG in `dist/busy-screenshots/`, and include key shots in the PR.
- Any new width rule (`Page` width, cap, column) gets an e2e assertion at the sizes where behavior changes (`320`, `1280`, `2560`).

## 2. Check all 8 "Where layouts break" causes

Look for the **cause**, not just past examples. Fix each finding with a failing geometry test first:

1. **Content setting its own size sharing a box**: long titles, deep breadcrumbs, dozens of subpages, or per-value tags squeezing a sibling (`min-w-0`, cap + scroll, fold into menu/picker, or move to own line). Never turn unbounded values (`due:2026-12-01`) into chips.
2. **Row growing with data**: chips/filters must fit one measured line (rest in picker); tracks switch to `FilterSelect` past a few items; long lists show count + a few + `ShowAll`; combine related controls so mobile toolbars don't stack extra rows.
3. **Text metrics vs fixed sizes**: `1.5` line height rides high or clips in fixed-height boxes (`h-4` badges need `leading-none`). Measure box height, text vertical centering, and sibling badge/chip alignment on the same line.
4. **Wrap in the wrong place**: keep atomic units whole (`whitespace-nowrap` / `&nbsp;` on `"just now"`, `"10 MB"`, `1/2`, shortcuts); in squeezed badges, truncate the value first while keeping the state word (`"overdue"`), full text in `title`.
5. **Layers and scroll**: scroll through the busy seed — check sticky headers for top gaps or `z-10` bleed-through, verify `scrollbar-gutter-stable` prevents row shift, and confirm no nested double scroll.
6. **Transient state moving layout**: `"Saving…"` or `"1 change to sync"` must not wrap rows or jump heights (delay or reserve slot). No transition on keyboard-driven items where a focus ring would trail.
7. **User text read as markup**: verify text starting with `1. `, `#`, `-`, or code fences renders as plain text where expected without rewriting the stored markdown body.
8. **Focus and names after a change**: rows moving elsewhere (Pin, Move to) keep focus via `focusKey`; every popover/tablist/menu has an accessible name; closed overlays cannot capture clicks (`checkPattern`).

## 3. Check layout details, controls, forms, motion & words

- **Layout details**: images carry `width`/`height` (below-fold lazy, decorative `alt=""`); headings descend without skipping levels (`scroll-margin-top` on anchors); fixed edge elements respect `env(safe-area-inset-*)`; sheets/drawers/dialogs set `overscroll-contain`; controls use `touch-manipulation`; reading lines ≤ ~80 chars (`text-wrap: balance` headings, `pretty` paragraphs); `tabular-nums` for aligned/changing figures; ellipsis `…`; empty states never render broken boxes; lists >50 rows paginate/virtualize; no layout reads (`getBoundingClientRect`) during render.
- **Controls & keyboard**: `<button>` for actions, `<a>` for navigation (preserve Ctrl/middle-click); every control keyboard-reachable with visible `:focus-visible` ring (never covered by sticky headers); `Escape` closes overlays; ≥ 24 px targets, ≥ 16 px inputs, never disable zoom; hover-only affordances behind `desktop-mouse:`; destructive actions confirm or undo; gestures have click/keyboard equivalents; filter/tab/open state lives in the URL.
- **Forms**: every field labelled with right `type`/`inputmode`; paste never blocked; label click focuses field; inline errors beside field (first takes focus); submit stays enabled until request starts (spinner while running); warn on unsaved leave; `autocomplete`/`spellCheck={false}` on ids/codes/emails/tags; example placeholders ending with `…`.
- **Motion & theme**: animate `transform`/`opacity` only (never `transition: all`); honour `prefers-reduced-motion`; interruptible; `role="status"`/`aria-live="polite"` for async results; `color-scheme` and `theme-color` follow theme; WCAG AA contrast in light & dark (`test/e2e/contrast.test.ts`).
- **Words & i18n**: every sentence via `t` in both `en` and `pt-BR`; `Intl` with `locale` from `lib/lang.ts`; `translate="no"` on user content/tags/code; consistent action names through a flow (`"Publish"` → `"Published"`); curly quotes in prose; sentence case and `and` (not `&`); remove any border, label, or number carrying no information.
- **Actions**: hold the answer of each server action the change adds (`hold` in `test/e2e/action-progress.test.ts`): its button has a spinner, `aria-busy`, the same name and focus, a second click sends nothing, and `ActionStatus` says "Working…"; released, a success toast (or nothing, where the result is plainly on screen: say which in the PR); answered 4xx, an error toast, the row kept and nothing left working; answered `401`, the sign-in screen with no toast; never answered (move the page clock: `page.clock.install()`, then `fastForward(16_000)`), the "didn’t answer in time" warning toast, nothing left working and, for an optimistic change, nothing rolled back. Success, warning and error differ by icon and words, not color alone, and offline is a warning everywhere (`Notice`), a wrong token an error.
- **Re-querying**: with notes already on screen, delay `GET /api/notes` and change the sort, the search or the Space (in the main list and in a `pad-view`, every layout): the old notes are dimmed, their region says `aria-busy="true"`, the bar shows under the page's header and toolbar (in a view embedded in a note, under that view's own header) and the `Loading…` badge over a long result, the bar finishes with a sweep and a fade even when the answer is instant, and neither the region's height nor its top moves when it comes or goes; the next page and the 5 s poll never dim (`test/e2e/stale.test.ts`). Any other wait over content kept on screen (a note being fetched, in `test/e2e/note-busy.test.ts`) is the same `Busy`: dimmed, `aria-busy`, bar and badge, and nothing moves. Dimmed text keeps 3:1 in light and dark, at 320 px and 1280 px.
- **First load**: delay `GET /api/*` and open each screen the change touches: no empty or missing-view message, zero count or empty list shows before the first answer (a read refused `401` is none), and a `Loading` state (a shape like the content, words only where none fits) is announced instead; blocked, one warning card says offline over still placeholders (`test/e2e/loading.test.ts`; add the screen there). **Failed read**: make the screen's API reads answer 500: one `FailedNotice` with Retry, no empty message, endless `Loading…` or toast, and the content back after Retry (`test/e2e/failed-reads.test.ts`). **Missing page and crash**: open an address that is no page (`/nope`) signed in and signed out: the not-found page with Home (and Go back only from a page of the app), zero `/api/*` requests, `/api/nope` still JSON; open `/notes/<unknown>` (and the older `?note=<unknown>`): a message until dismissed, no toast; block a lazy chunk and answer a read in a shape nobody expected: the crash screen with Reload, never a blank page, and typed text kept (`test/e2e/fallbacks.test.ts`).

## 4. Run automated UI checks

```sh
bun test test/web/styles.test.ts test/web/hardcoded-text.test.ts test/web/unused-text.test.ts test/web/utils.test.ts
bun test test/e2e/patterns.test.ts test/e2e/names.test.ts test/e2e/contrast.test.ts
```

Relevant area suites: `test/e2e/layout.test.ts`, `layouts.test.ts`, `scroll.test.ts`, `busy.test.ts`, `busy-places.test.ts`, `workspace.test.ts`, `agents.test.ts`, `theme.test.ts`, `consistency.test.ts`.

## 5. PR gate

- Fill `## Design audit` in the PR description listing: which of the 8 causes were checked, which screen sizes and themes were verified, and whether the busy workspace was checked.
- Attach visually inspected screenshots under `## Screenshots` (`screenshots` skill).
- **Do NOT enable auto-merge** on a PR that changes what the PWA shows — wait for maintainer review.
