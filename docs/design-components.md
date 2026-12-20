# Design components

Design decisions behind `src/web/components/shell/` and `src/web/components/ui/`. For component selection and checklists, see [`.agents/skills/design-components/SKILL.md`](../.agents/skills/design-components/SKILL.md); inspect every control live at `/_dev/components` under `bun run dev`.

## Custom in `shell/` vs. library adapter in `ui/`

Wrap a Base UI/shadcn primitive in `components/ui/` when it already provides the accessible behavior (menus, dialogs, popovers, tooltips, checkboxes, switches, tabs, radio/toggle groups, combobox). Build custom inside `components/shell/` when platform or library defaults fall short:

- **`DateField` (`lib/calendar.ts`)**: native `<input type="date">` varies across browsers and shifts by local timezone; a UTC grid gives consistent keyboard navigation, `locale`/`weekStart`, and Warm Notebook styling.
- **Select family (`Select`, `InputGroupSelect`, `FilterSelect`, `MultiSelect`, `FilterMultiSelect`)**: dedicated trigger contracts per role (field, input addon, toolbar chip) over one `Popover` + choice base.
- **`CaretList`**: inline completions anchored to a textarea's caret without stealing focus.

Swapping the underlying primitive library changes `components/ui/` (and thin adapter wiring in `shell/`) while preserving `shell/` props, `pad-*` slots, and state attributes (`test/web/design-layer.test.tsx`).

## Key mechanics

- **One role, one component**: repeated class lists for a role belong in `shell/`; screens never import `ui/` or `@base-ui/react`.
- **WAI-ARIA overlay quirks** (`test/e2e/patterns.test.ts`, `focus.test.ts`):
  - Held keys pressed as a menu opens are queued until focus enters (`lib/held-keys.ts`).
  - Menus, dialogs, popovers, comboboxes, and tooltips animate open but **close immediately** so fading overlays never swallow clicks.
  - `MenuTrigger` `focusKey` restores focus after an action moves its row (`lib/focus-follows.ts`).
- **Popovers** cap width to `max-w-(--available-width)`; `Combobox` portals inside a `Drawer` so sibling controls stay accessible.
- **Dev workbench**: `/_dev/components` and `/_dev/prototypes` are gated behind `NODE_ENV !== "production"` and never bundled into `dist/web` (`404` in production).
