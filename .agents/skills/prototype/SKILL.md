---
name: prototype
description: "Build, inspect, screenshot, share, and clean up dev-only PWA prototypes under /_dev/prototypes using real shared/ui/components/ primitives and Warm Notebook tokens. Use when mocking up a screen, creating the images of an issue's Prototype section, or exploring UI options."
---

# Prototype a screen

Build interactive sketches under `/_dev/prototypes/<slug>` with real `src/shared/ui/components/` primitives and Warm Notebook tokens — never throwaway static HTML, real user data, or real API/DB calls. (`src/app/ui/components/dev/` is gated by `NODE_ENV !== "production"`, excluded from `dist/web`, and `404` in production.) Catalog: [docs/design-components.md](../../../docs/design-components.md#key-mechanics). If layout/direction is still open, run [mockup-first](../mockup-first/SKILL.md) first.

1. **Reuse primitives:** check [design](../design/SKILL.md), [design-components](../design-components/SKILL.md), or `/_dev/components` under `bun run dev`.
2. **Create component:** copy `src/app/ui/components/dev/prototypes/starter.tsx` to `src/app/ui/components/dev/prototypes/<slug>.tsx`. Accept `{ bare = false }: PrototypeProps` and omit `RailToggle` when `bare` is true (`?bare=1` clean shots). Use made-up sample data + local `useState` covering key states (default, empty, error/warning, long text, agent note). Checks inside `/dev/`: `hardcoded-text.test.ts` skips it (plain English OK); `styles.test.ts`, `architecture.test.ts`, and `lint` apply (canonical Tailwind, tokens, `shared/ui/components/`-only, ≤200 LOC/file).
3. **Register:** add `{ slug, title, description, Component }` to `PROTOTYPES` in `src/app/ui/components/dev/prototypes/registry.ts` (default `frame: "page"` renders rail + `ThemeSwitcher`; set `frame: "fullscreen"` only if rendering own `<Workspace>`).
4. **Fast check:** `bun test test/shared/ui/styles.test.ts test/app/ui/dev-workbench.test.tsx test/architecture.test.ts && bun run lint`
5. **Inspect & capture:** view live at `/_dev/prototypes/<slug>` (toggle Light/Dark). Shoot headless with [screenshots](../screenshots/SKILL.md) (no `seed` needed) across sizes in [design-audit](../design-audit/SKILL.md):
   ```ts
   export default {
     shots: [
       { name: "<slug>-1280", path: "/_dev/prototypes/<slug>?bare=1" },
       { name: "<slug>-1280-dark", path: "/_dev/prototypes/<slug>?bare=1", dark: true },
       { name: "<slug>-390", path: "/_dev/prototypes/<slug>?bare=1", width: 390, height: 844 },
       { name: "<slug>-320", path: "/_dev/prototypes/<slug>?bare=1", width: 320, height: 568 },
       {
         name: "<slug>-1920",
         path: "/_dev/prototypes/<slug>?bare=1",
         width: 1920,
         height: 1080,
         scale: 1,
       },
     ],
   };
   ```
   Use `act` to **exercise every option and interactive branch** (not just the default view), add `2560×1440` (`scale: 1`) when touching width/layout, run `bun scripts/screenshots.ts <scenario.ts> <out-dir>`, and visually inspect every PNG.
6. **Share:**
   - Issue ([create-issue](../create-issue/SKILL.md)): show draft + PNGs first; after approval run `bun run upload:images --issue <n> <png>...` (for a new issue, create it first, then add the images) and place under `## Prototype` starting with `"A sketch with sample data, not the final design."` + italic captions. Keep temp files off `main`.
   - Draft PR awaiting sign-off ([ship-change](../ship-change/SKILL.md)): may stay committed on the feature branch with `/_dev/prototypes/<slug>` + a screenshots artifact (`bun run pr:artifact`).
7. **Clean up before merge:** delete temporary files under `src/app/ui/components/dev/prototypes/` (keep `starter.tsx`) and their `registry.ts` entries, then run `bun test test/app/ui/dev-workbench.test.tsx test/app/ui/bundle.test.ts`.
