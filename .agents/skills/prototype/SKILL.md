---
name: prototype
description: Build, inspect, screenshot, share, and clean up dev-only PWA UI prototypes under /_dev/prototypes using real components/shell/ primitives and Warm Notebook tokens. Use when prototyping or mocking up a screen, creating ## Prototype images for an issue, or exploring UI options before implementing a feature.
---

# Prototype a screen

Build UI prototypes inside the dev workbench (`/_dev/prototypes/<slug>`) using the real design layer (`src/web/components/shell/`) and Warm Notebook tokens — **never** throwaway static HTML sketches, never real user data, and never touching the real database. Deep workbench/component catalog: [docs/design-components.md](../../../docs/design-components.md#key-mechanics).

If a new screen's structure, hierarchy, or visual feel is still open, run [mockup-first](../mockup-first/SKILL.md) first to pick a layout before building the `/_dev/prototypes/` sketch.

_(Everything under `src/web/components/dev/` is gated behind `NODE_ENV !== "production"`, excluded from `dist/web`, and returns `404` in production.)_

## Steps

1. **Review existing primitives first.**
   - Load `design` and `design-components`, or inspect `/_dev/components` under `bun run dev`.
   - Reuse real `src/web/components/shell/` controls (`Page`, `PageHeader`, `PageToolbar`, `PageSection`, `Button`, `Segmented`, `Select`, `DateField`, `Dialog`, `Drawer`, `Row`, `ClickableCard`, `MetaBadge`, etc.) and Warm Notebook tokens so the prototype accurately reflects how the shipped feature will look and behave.

2. **Create the prototype component.**
   - Copy `src/web/components/dev/prototypes/starter.tsx` to `src/web/components/dev/prototypes/<slug>.tsx`.
   - Accept `{ bare = false }: PrototypeProps` and omit `RailToggle` when `bare` is true (used by `?bare=1` clean screenshots).
   - Use realistic made-up sample data and local React state (`useState`) so interactive states (default, empty, error/warning, long text, agent note) can be inspected live. **Never** use real scratchpad notes or call the real API/database.
   - **What checks apply inside `/dev/`**:
     - `test/web/hardcoded-text.test.ts` **skips** `/dev/`, so plain English sample strings are fine without editing `src/shared/i18n/`.
     - `test/web/styles.test.ts`, `test/architecture.test.ts`, and `bun run lint` **do** check `/dev/`: keep canonical Tailwind classes, Warm Notebook tokens, `shell/`-only imports (never `components/ui/` or `@base-ui/react`), and ≤ 200 LOC per file.

3. **Register the prototype.**
   - Add an entry to `PROTOTYPES` in `src/web/components/dev/prototypes/registry.ts`:
     ```ts
     {
       slug: "<slug>",
       title: "<Readable title>",
       description: "<One line explaining what this prototype explores.>",
       // frame: "fullscreen", // uncomment only if the prototype renders its own <Workspace>
       Component: MyPrototype,
     }
     ```
   - Default `frame: "page"` renders inside the workbench rail + `ThemeSwitcher`; appending `?bare=1` hides the rail for standalone screenshots.

4. **Run fast checks so the prototype never breaks CI.**

   ```sh
   bun test test/web/styles.test.ts test/web/dev-workbench.test.tsx test/architecture.test.ts && bun run lint
   ```

5. **Inspect live and capture screenshots.**
   - Live preview: `bun run dev`, open `/_dev/prototypes/<slug>` (or browse `/_dev/prototypes`), and toggle Light/Dark via the rail's `ThemeSwitcher`.
   - Headless screenshots via `scripts/screenshots.ts` (write scenario outside repo or in `dist/`; **no `seed` needed**):
     ```ts
     export default {
       shots: [
         { name: "<slug>-1280", path: "/_dev/prototypes/<slug>?bare=1" },
         { name: "<slug>-1280-dark", path: "/_dev/prototypes/<slug>?bare=1", dark: true },
         { name: "<slug>-390", path: "/_dev/prototypes/<slug>?bare=1", width: 390, height: 844 },
         { name: "<slug>-320", path: "/_dev/prototypes/<slug>?bare=1", width: 320, height: 568 },
       ],
     };
     ```
     Run `bun scripts/screenshots.ts <scenario.ts> <out-dir>` (use `act` to toggle interactive states like popovers, errors, or empty states for extra shots).
   - **Open and visually inspect every PNG** with `read_file` before sharing — check alignment, wrapping, clipping, contrast, and light/dark appearance.

6. **Share according to context.**
   - **For a GitHub issue (`create-issue`)**:
     - Show the issue draft and screenshots to the user first.
     - Only once the user approves filing, upload with:
       ```sh
       bun run pr:assets --folder issue-prototypes <png>...
       ```
     - Place under `## Prototype`, starting with `"A sketch with sample data, not the final design."` followed by each image and an italic caption.
     - Do **not** leave temporary prototype files uncommitted/committed on `main`.
   - **For an interactive draft PR awaiting design sign-off (`ship-change`)**:
     - You may keep the prototype committed on the feature branch while waiting for approval, linking `/_dev/prototypes/<slug>` and uploaded screenshots in the draft PR.

7. **Clean up before shipping.**
   - Delete temporary prototype files under `src/web/components/dev/prototypes/` and remove their entries from `registry.ts` before merging the real feature (always keep `starter.tsx`).
   - Verify cleanup:
     ```sh
     bun test test/web/dev-workbench.test.tsx test/web/bundle.test.ts
     ```
