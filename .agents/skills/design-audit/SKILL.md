---
name: design-audit
description: Pre-PR design, layout, responsive, and a11y audit for PWA changes across 320–2560 px and busy workspaces. Use before opening a visual PR or fixing layout/a11y regressions.
---

# Design audit

Inspect rendered PNGs ([screenshots](../screenshots/SKILL.md)) — never guess. Fix layout bugs with a failing geometry test first.

1. **Take the pictures** at the sizes and themes the list below names, and of a busy workspace (`bun run screenshots:busy`) for navigation, lists, toolbars, layouts, headers or Home. Include the ones that show the change.
2. **Go through the list:** run `bun run checklist screens` (`checklists/screens.toml`), which prints the tests to run, then what breaks on a screen, how to see it and what usually fixes it. Answer each one from the pictures or the running app.
3. **PR:** summarize causes, sizes/themes, and busy-workspace status in `## Design audit`; link the screenshots artifact in `## Screenshots`; keep auto-merge OFF.
