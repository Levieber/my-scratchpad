---
name: design-audit
description: Pre-PR design, layout, responsive, and a11y audit for PWA changes across 320–2560 px and busy workspaces. Use before opening a visual PR or fixing layout/a11y regressions.
---

# Design audit

Inspect rendered PNGs ([screenshots](../screenshots/SKILL.md)) — never guess. Fix layout bugs with a failing geometry test first.

1. **Viewports & busy workspace:** check light (+ dark when colors change) at `320×568` (no sideways scroll/squeeze), `390×844` (phone), `720/721` (`wide:` flip), `1280×800` (laptop), and `1920×1080`/`2560×1440` (`scale: 1`) for width/layout changes. Run `bun run screenshots:busy` for nav, lists, toolbars, layouts, headers, or Home; inspect `dist/busy-screenshots/` and include key PNGs.
2. **8 layout-break causes:**
   1. Unbounded siblings squeezing neighbors (`min-w-0`, cap+scroll, fold, never per-value chips).
   2. Rows growing with data (1 measured chip line, `FilterSelect` tracks, `ShowAll` caps).
   3. Text vs fixed height (`h-4` badges use `leading-none`).
   4. Bad wrapping (`whitespace-nowrap` units; truncate values before state words).
   5. Layers/scroll (sticky headers, `z-10` bleed, `scrollbar-gutter-stable`, no double scroll).
   6. Transient jumps (`"Saving…"`, busy bars, badges reserve space or take zero height).
   7. User text parsed as markup (`#`, `1. `, `-`, fences stay plain text).
   8. Focus/names after change (`focusKey` on moving rows, named overlays/tabs/menus, closed overlays don't block clicks).
3. **States, a11y & tests:** loading placeholder (never empty/`0` before first answer), stale dim (`Busy`, never poll/next-page), `FailedNotice`+Retry, `OfflineNotice`, `CrashScreen`/`NotFoundScreen`, `pending`+timeout warning, WCAG AA contrast, `en`+`pt-BR` via `t`+`locale`, ≥24×24 px targets, ≥`1rem` inputs, hover behind `desktop-mouse:`, `prefers-reduced-motion`, `Escape` closes overlays.
   Run: `bun test test/shared/ui/styles.test.ts test/shared/ui/hardcoded-text.test.ts test/shared/ui/unused-text.test.ts test/shared/ui/utils.test.ts test/e2e/patterns.test.ts test/e2e/names.test.ts test/e2e/contrast.test.ts`
4. **PR:** summarize causes, sizes/themes, and busy-workspace status in `## Design audit`; link the screenshots artifact in `## Screenshots`; keep auto-merge OFF.
