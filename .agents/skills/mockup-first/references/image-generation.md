# Image generation & prompt template

Reference for steps 2, 3, and 5 of [mockup-first](../SKILL.md).

## Generator options (ask in step 2)

Do **not** guess which path the user wants or can reach. In step 2, list only the paths available in the current session, with the recommended one first, and reuse the answer for step 5:

1. **Built-in image generator** (e.g. Antigravity's `image-generator` subagent, powered by Nano Banana) when available and no specific web-UI version is required.
2. **Signed-in browser at Google AI Studio (`aistudio.google.com`)** when Nano Banana 3 via AI Studio is wanted and a signed-in browser session is already attached.
3. **Manual handoff** (always available — including when the user already has Nano Banana open in another window or OS): output complete prompts and wait for the returned image paths.

## WSL & auth rules

- Under WSL, Linux browser tools cannot assume access to the Windows host's logged-in Chrome/Edge profile, cookies, or GUI session.
- Only automate AI Studio when a browser bridge is already attached to a signed-in session (or a signed-in Linux browser already exists).
- **Never** copy cookies, defeat login/profile boundaries, or solve/bypass sign-in, 2FA, or CAPTCHA gates — stop and switch to manual handoff.

## Prompt template

Use the same structure for options A, B, and the final mockup (attaching a recent real app screenshot whenever one exists):

```text
2K UI mockup of <screen name>, <target device>, <width>x<height> (<aspect ratio>).
UI copy language: <en | pt-BR>.

Style authority:
- Attached screenshot shows the real app. Match its Warm Notebook visual system
  (surfaces, borders, Warm Notebook colors, system typography, density, quiet
  counts, single primary action, simple line icons).
- Do not invent a new visual theme or decorative illustration style.

Layout & hierarchy:
- <Describe structure, navigation, grouping, and primary focus.>
- <For A vs B: make structure, hierarchy, and feel genuinely divergent — not
  a color swap.>
- <For Final: apply the user's chosen/mixed decisions while keeping the real
  app screenshot as style authority.>

Exact UI copy (verified against real app behavior/queries):
- <List exact headings, labels, buttons, empty/error states, and sample items.>
- Legible text only; no lorem ipsum or claims that contradict the real query.
```
