---
name: screenshots
description: Screenshots of the PWA for a pull request's description or the README. Use when a PR changes what the PWA shows, when the user asks for screenshots or to "show" a change, or when the README's screenshots need redoing after a visual change.
---

# Screenshots

The detail is in `docs/screenshots.md`. Update it in the same change when something here moves.

- A scenario (default export: `{ seed(api), shots }`, typed in `scripts/screenshots.ts`) seeds made-up notes through the API on an in-memory server; `bun scripts/screenshots.ts <scenario.ts> <out>` shoots it in the system Chrome at 2×. No imports needed, so a PR's scenario lives outside the repo or in `dist/`, never committed.
- Each shot: `name`, `path` (or a function, for one known only after an earlier `before`), optional `width`/`height` (1280×800), `dark`, `scale`, `before(api)` (change data first), `act(page)` (open or click, then **wait for the element the shot is about**, never a fixed time).
- Cover the states that matter (before/after, empty, error, owner vs visitor), a phone (390×844) and a desktop, dark when colors change. A layout or width change goes from 320×568 up to 1920×1080 or 2560×1440 (`scale: 1`): the sizes and what each catches are in `docs/design-system.md` (Screen sizes). Short viewports for small things. Never real data.
- **Prototypes**: dev-only screens registered in `src/web/components/dev/prototypes/registry.ts` live at `/_dev/prototypes/<slug>` during `bun run dev` and `scripts/screenshots.ts` (append `?bare=1` or set `frame: "fullscreen"` to omit the workbench rail; no `seed` needed; excluded from production builds).
- **Busy too**: a change to navigation, lists, toolbars, layouts, headers or Home is also checked with `bun run screenshots:busy` (`scripts/busy-screenshots.ts`, on the seed of `test/e2e/busy-seed.ts` → `dist/busy-screenshots/`, git-ignored); its relevant shots go in the PR's `## Screenshots`, and a new screen gets a shot there.
- **Look at every PNG** before using it.
- A PR's: `bun run pr:assets <png>...` → the `assets` branch (orphan, one folder per branch, links pinned to the commit), prints `<img>` lines for the description; put them in tables, a line saying what each shows. It pushes: only when the user asked for the PR or the screenshots, or under the `implement-issue` / `create-issue` workflow.
- The README's: `bun run build:screenshots` (`scripts/readme-screenshots.ts`) → `docs/images/`; commit them with the visual change that caused them.
