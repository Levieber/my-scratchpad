---
name: screenshots
description: Capture, visually inspect, and upload PWA screenshots for PRs or rebuild the README gallery via scripts/screenshots.ts. Use when a PR changes PWA visuals, showing a change, or rebuilding README screenshots.
---

# Screenshots

Uses `scripts/screenshots.ts` (made-up notes on an in-memory server, system Chrome via `playwright-core` at 2× default; set `CHROME` if missing; never touches a real scratchpad). Prototypes: [prototype](../prototype/SKILL.md). Videos/frames: [videos](../videos/SKILL.md). Viewports: [design-audit](../design-audit/SKILL.md).

1. **Temporary scenario** (outside repo or in `dist/`; never commit; no imports):
   ```ts
   export default {
     async seed(api) {
       const note = await api("POST", "/api/notes", { body: "# Trip\nSee [[Packing list]]." });
       await api("POST", "/api/notes", { body: "# Packing list" }, "claude-code");
       return {
         id: note.id,
         shared: (await api("POST", `/api/notes/${note.id}/share`)).share.path,
       };
     },
     shots: ({ id, shared }) => [
       { name: "note-1280", path: `/?note=${id}` },
       { name: "note-1280-dark", path: `/?note=${id}`, dark: true },
       {
         name: "shared-phone",
         path: shared,
         width: 390,
         height: 844,
         act: (p) => p.getByRole("heading", { name: "Trip" }).waitFor(),
       },
     ],
   };
   ```
   - Fields: `name`, `path` (string or fn after prior `before`), `width`/`height` (`1280×800`), `dark`, `scale` (`2`; use `scale: 1` for `1920`/`2560`), `before(api)`, `act(page)`.
   - Optional `token`: made-up bearer token for sign-in / Account & access › Devices (each shot starts signed out; delete piling sessions in `before` via `GET`/`DELETE /api/sessions/:id`).
   - Wait for the exact element in `act` (never fixed sleeps); lower `height` for short dialogs instead of cropping; never use real user data.
2. **Capture:** `bun scripts/screenshots.ts <scenario.ts> <out-dir>`. Cover key states (before/after, empty, full, error, owner vs visitor) plus standard `390×844` + `1280×800` (+ dark for color changes; `320×568` & `1920×1080`/`2560×1440` `scale: 1` for layout). For nav, lists, toolbars, layouts, headers, or Home, also run `bun run screenshots:busy` (`scripts/busy-screenshots.ts`, `test/e2e/busy-seed.ts` → git-ignored `dist/busy-screenshots/`; add a shot for new top-level screens).
3. **Inspect every PNG** before citing/uploading; re-shoot if unsettled, wrong state, clipped, or overlapping.
4. **Upload (when asked / `ship-change` / `create-issue`):** `bun run pr:assets <png>...` (folder = branch) or `--folder <name>` (e.g. `issue-prototypes`). Pushes to orphan `assets` branch pinned by commit SHA without touching your working tree; replaces only this folder. Put printed `<img>` lines in Markdown tables under `## Screenshots` (last PR section): one row per state, columns per viewport/side, one-line captions (include busy shots when applicable).
5. **README gallery (`docs/images/`):** `bun run build:screenshots` regenerates `app.png`, `app-dark.png`, and `scale: 1` shots (`pages`, `links`, `history`, `board`, `agents`, `agents-phone`, `phone`, `shared`) from `scripts/readme-screenshots.ts`. Inspect every changed PNG, verify `README.md` `alt` text, and commit on the same branch.
