---
name: design-audit
description: Pre-PR design, layout, responsive, and accessibility audit for any my-scratchpad PWA change. Use before opening a PR that changes what the PWA shows, when auditing a screen across viewports (320 px to 2560 px) and busy workspaces, or when fixing visual/layout/a11y regressions.
---

# Design audit

Inspect rendered PNGs (`screenshots` skill) — never guess. Fix layout findings with a failing geometry test first.

## 1. Viewports & busy workspace

Check light (and dark when colors change): `320×568` (no sideways scroll/squeezing), `390×844` (phone shot), `720/721` (`wide:` flip), `1280×800` (laptop shot), and `1920×1080` / `2560×1440` (`scale: 1`) when touching width/layout.

For navigation, lists, toolbars, layouts, headers, or Home: run `bun run screenshots:busy`, open relevant PNGs in `dist/busy-screenshots/`, and include key shots in the PR.

## 2. The 8 layout-break causes

1. **Unbounded sibling sizing**: long titles, deep breadcrumbs, subpages, or per-value tags squeezing siblings (`min-w-0`, cap + scroll, fold, never per-value chips).
2. **Row growing with data**: keep chips to one measured line, switch tracks to `FilterSelect`, cap lists with `ShowAll`.
3. **Text metrics vs fixed height**: check `h-4` badges use `leading-none` and align with siblings.
4. **Bad wrapping**: keep short units whole (`whitespace-nowrap`); truncate values before state words.
5. **Layers & scroll**: check sticky headers, `z-10` bleed-through, `scrollbar-gutter-stable`, no double scroll.
6. **Transient state jumping**: `"Saving…"` / busy bars / badges must reserve space or take no height.
7. **User text read as markup**: titles/lines starting with `#`, `1. `, `-`, or fences stay plain text.
8. **Focus & names after change**: `focusKey` on moving rows, named popovers/tabs/menus, closed overlays don't swallow clicks.

## 3. Core checks & tests

- **States**: loading placeholder (never empty/`0` before first answer), stale dim (`Busy`, never poll/next-page), `FailedNotice` + Retry, `OfflineNotice`, `CrashScreen`/`NotFoundScreen`, action `pending` + timeout warning, WCAG AA contrast, `en` + `pt-BR` via `t` and `locale`.
- **Targets & inputs**: ≥ 24×24 px targets, ≥ `1rem` inputs, hover-only behind `desktop-mouse:`, `prefers-reduced-motion`, `Escape` closes overlays.
- Run:
  ```sh
  bun test test/web/styles.test.ts test/web/hardcoded-text.test.ts test/web/unused-text.test.ts test/web/utils.test.ts
  bun test test/e2e/patterns.test.ts test/e2e/names.test.ts test/e2e/contrast.test.ts
  ```
- Summarize checked causes, sizes/themes, and busy-workspace status in `## Design audit`, attach `## Screenshots`, and keep auto-merge OFF.
