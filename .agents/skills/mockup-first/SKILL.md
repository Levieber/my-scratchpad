---
name: mockup-first
description: 7-step mockup-first screen workflow (interview, two divergent mockups, pause, final mockup, prototype translation, side-by-side diff) before `prototype` or `ship-change`. Use for open-ended new screens or divergent UI directions.
---

# Mockup-first

Run strictly one step at a time when layout, hierarchy, or mood is open. For tweaks matching existing patterns, go straight to [prototype](../prototype/SKILL.md) or [ship-change](../ship-change/SKILL.md). _(In `.agents/skills/`; `.claude/skills` symlinks there for Claude Code and Antigravity.)_

1. **Request:** capture screen goal, target viewport/aspect ratio, and UI copy language. Load [design](../design/SKILL.md) so prompts fit Warm Notebook foundations.
2. **Interview _(hard stop)_:** ask up to 5 questions in one round covering gaps: audience/context, required content & states (empty/error/offline), primary priority, visual mood, and what to avoid. Wait for answers.
3. **Two divergent mockups:** generate two 2K mockups at the target aspect ratio — genuinely different structure, hierarchy, and feel (not color swaps) — with legible copy in the request's language. Pick the first available path:
   1. Built-in image generator (e.g. Antigravity's `image-generator` subagent, Nano Banana) when no specific web-UI version is required.
   2. Signed-in `aistudio.google.com` browser session when Nano Banana 3 via AI Studio is requested or no built-in generator exists.
   3. Manual handoff (incl. WSL when host browser is unreachable): print both complete prompts (aspect ratio, 2K target, layout contrast, exact copy, Warm Notebook cues) for the user to run and return image paths.
   - **WSL & auth:** Linux browser tools cannot assume access to the Windows host's logged-in profile, cookies, or GUI; only automate AI Studio with an already attached signed-in session. Never copy cookies or bypass login, 2FA, or CAPTCHA gates — stop and hand off.
4. **Pause _(hard stop)_:** show both mockups with a one-line bet for each. Wait for the user to pick one, mix elements, or request another direction.
5. **Final mockup _(hard stop)_:** generate one final mockup from the user's decision (same ratio/language). Treat it as the layout & hierarchy contract; re-confirm if anything changed meaningfully.
6. **Code (`prototype` → `ship-change`):** mockup governs structure, hierarchy, grouping, proportions, and states; repo rules override literal pixels — Warm Notebook tokens ([design](../design/SKILL.md)), `shell/`-only ([design-components](../design-components/SKILL.md)), `lucide-react` icons, and `en`+`pt-BR` via `t` when shipping. Never crop/upscale mockup slices as art; only generate a standalone illustration (mockup attached as reference) when custom art is genuinely wanted. Build `/_dev/prototypes/<slug>` first ([prototype](../prototype/SKILL.md)) for sign-off/`## Prototype` ([create-issue](../create-issue/SKILL.md)) or draft PR; once approved, ship via [ship-change](../ship-change/SKILL.md) and remove the temporary prototype.
7. **Side-by-side check:** capture `/_dev/prototypes/<slug>?bare=1` (or the real screen) via [screenshots](../screenshots/SKILL.md) at the mockup's dimensions. Inspect both PNGs together, fix noticeable layout/spacing/wrapping/copy diffs, and repeat. Before shipping a real screen, run the full [design-audit](../design-audit/SKILL.md) viewport/state pass (`320×568`, `390×844`, `720/721`, `1280×800`, `1920×1080`/`2560×1440` `scale: 1`, light/dark, `screenshots:busy`). Deliver mockup + screenshot side by side with remaining diffs (separating intentional repo adaptations from open gaps).

_(Adapted from [Viktor Kav's Nano Banana 3 workflow](https://viktorkav.com.br/apoio/nano-banana-3/).)_
