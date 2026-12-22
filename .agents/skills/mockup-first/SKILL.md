---
name: mockup-first
description: Explore a new screen's layout, hierarchy, and feel through a strict 7-step mockup-first workflow (interview, two divergent mockups, pause, final mockup, prototype translation, side-by-side visual check) before implementing a PWA feature. Use when designing an open-ended new screen or exploring divergent UI directions before running `prototype` or `ship-change`.
---

# Mockup-first screen design

Run these steps **one at a time** before writing UI code when a screen's structure, hierarchy, or mood is still open. For small tweaks that already follow an existing screen pattern, skip straight to [prototype](../prototype/SKILL.md) or [ship-change](../ship-change/SKILL.md).

_(Lives in `.agents/skills/mockup-first/`; `.claude/skills` symlinks there, so both Claude Code and Antigravity load this file.)_

## Steps

1. **Request.**
   - Capture the screen description, target device/viewport (e.g. phone `390×844` or desktop `1280×800`), and the language of the UI copy.
   - Load [design](../design/SKILL.md) so later mockup prompts stay compatible with Warm Notebook foundations (light/dark feel, quiet counts, one primary action, simple line icons, phone-first layout).

2. **Interview _(hard stop)_.**
   - Ask up to **5 focused questions in one round** covering what is still missing:
     1. Who the screen is for and the context they open it in.
     2. What must appear (data, actions, key states like empty/error/offline).
     3. What matters most (the primary task or hierarchy).
     4. What visual feel/mood the user wants (within Warm Notebook unless explicitly exploring something else).
     5. What the user explicitly does **not** want.
   - **Stop and wait for answers.** Do not generate mockups before the user replies.

3. **Two divergent mockups.**
   - Produce **two** 2K mockups at the target device's aspect ratio.
   - Make them **genuinely different directions** (structure, hierarchy, navigation, and mood), **not** two color variations of the same layout.
   - Require legible UI copy in the language of the request (never gibberish/lorem ipsum).
   - **How to generate (pick the first path that works in the current environment):**
     1. **Built-in image generator** (e.g. Antigravity's `image-generator` subagent, powered by Nano Banana) when no specific web-UI model version is required.
     2. **Browser at Google AI Studio (`aistudio.google.com`)** using the user's already signed-in session when Nano Banana 3 via AI Studio is requested or no built-in image generator is available.
     3. **Manual handoff fallback** (including WSL when the host browser is unreachable): output both complete prompts (aspect ratio, 2K target, layout contrast, exact UI copy, and Warm Notebook cues) so the user can generate them in their own browser and reply with the saved files or paths.
   - **WSL & browser access:** Under WSL, Linux browser tools cannot assume access to the Windows host's logged-in Chrome/Edge profile, cookies, or GUI session. Only automate AI Studio if a browser bridge is already attached to a signed-in session (or a signed-in Linux browser already exists). **Never** copy cookies, try to defeat login/profile boundaries, or solve/bypass sign-in, 2FA, or CAPTCHA gates — stop and hand off to the user directly.

4. **Pause & decide _(hard stop)_.**
   - Show both mockups and state each option's core bet in **one line**.
   - **Stop and wait.** The user may pick one, mix elements from both, or ask for another direction.

5. **Final mockup _(hard stop)_.**
   - Generate the single final mockup reflecting what the user chose (same aspect ratio and target language).
   - Treat it as the **layout and hierarchy contract** before writing UI code. Confirm with the user before proceeding if the final image introduced any meaningful change.

6. **Translate into code (`prototype` first, then `ship-change`).**
   - **Precedence rule:** The approved mockup governs **structure, hierarchy, grouping, proportions, and intended states**. Repository rules win over literal pixels:
     - Warm Notebook tokens and typography from [design](../design/SKILL.md) (no hex colors, custom Tailwind palette colors, or arbitrary sizes).
     - `src/web/components/shell/` primitives only from [design-components](../design-components/SKILL.md) (never `components/ui/` or `@base-ui/react`).
     - `lucide-react` icons for UI controls. **Never crop or upscale slices of the mockup as art**; only generate a missing standalone illustration (with the final mockup attached as reference) if the screen genuinely needs one and the user wants custom art.
     - `en` + `pt-BR` copy via `t` when implementing the real screen.
   - **Two-stage build:**
     - _Sign-off stage:_ translate the approved mockup into `/_dev/prototypes/<slug>` following [prototype](../prototype/SKILL.md) using realistic `useState` sample data (default, empty, error, long text). That real component — not the generated image — backs `## Prototype` in [create-issue](../create-issue/SKILL.md) or an interactive draft PR awaiting approval.
     - _Production stage:_ once approved, follow [ship-change](../ship-change/SKILL.md) (API-first, tests, `en`/`pt-BR` i18n) and delete the temporary prototype file and `registry.ts` entry before merging.

7. **Side-by-side check.**
   - Capture the rendered `/_dev/prototypes/<slug>?bare=1` screen (or the real screen) via [screenshots](../screenshots/SKILL.md) at the **same aspect ratio and size** as the final mockup.
   - Visually inspect both PNGs together, fix layout, proportion, spacing, wrapping, and copy differences a careful eye would notice, and repeat until clean.
   - Before shipping a real screen, also run the full viewport/state pass from [design-audit](../design-audit/SKILL.md) (`320×568`, `390×844`, `720/721` `wide:` flip, `1280×800`, and `1920×1080` / `2560×1440` with `scale: 1` for width/layout; light/dark; and `bun run screenshots:busy` when applicable).
   - Deliver the final mockup and rendered screenshot **side by side**, with a concise list of what still differs — separating **intentional repo adaptations** (Warm Notebook tokens, system fonts, `lucide-react`) from any **open gaps**.
