# Design components

Design decisions behind `src/shared/ui/components/` and `src/shared/ui/primitives/`. Inspect every control live at `/_dev/components` under `bun run dev`.

## Custom in `shared/ui/components/` vs. library adapter in `primitives/`

Wrap a Base UI/shadcn primitive in `shared/ui/primitives/` when it already provides the accessible behavior (menus, dialogs, popovers, tooltips, checkboxes, switches, tabs, radio/toggle groups, combobox). Build custom inside `shared/ui/components/` when platform or library defaults fall short:

- **`DateField` (`shared/ui/helpers/calendar.ts`)**: native `<input type="date">` varies across browsers and shifts by local timezone; a UTC grid gives consistent keyboard navigation, `locale`/`weekStart`, and Warm Notebook styling.
- **Select family (`Select`, `InputGroupSelect`, `FilterSelect`, `MultiSelect`, `FilterMultiSelect`)**: dedicated trigger contracts per role (field, input addon, toolbar chip) over one `Popover` + choice base.
- **`CaretList`**: inline completions anchored to a textarea's caret without stealing focus.

Swapping the underlying primitive library changes `shared/ui/primitives/` (and thin adapter wiring in `shared/ui/components/`) while preserving `shared/ui/components/` props, `pad-*` slots, and state attributes (`test/shared/ui/design-layer.test.tsx`).

## Telling something went wrong

One component for each case, so that the same kind of trouble looks the same everywhere. An error in red text of its own fails `test/shared/ui/styles.test.ts`.

- **A field's value:** `FormField`'s error, under it.
- **It stays until someone acts, or content is missing:** `AlertCard`, `error` when the thing doesn't work until it is fixed and `warning` when it still does. One that appears by itself is `WarningCard`, which reads itself out. Inside a card, its small line: `Failed` or `Refused` (`src/modules/blocks/ui/components/card-said.tsx`).
- **How an action went, or why a control can't be used:** `Notice`, one line beside it. Its icon has the color, and its words stay in the text's.
- **An action whose place is gone:** a toast (`done()`, `handle()`).

## Key mechanics

- **One role, one component**: repeated class lists for a role belong in `shared/ui/components/`; screens never import `primitives/` or `@base-ui/react`.
- **WAI-ARIA overlay quirks** (`test/e2e/patterns.test.ts`, `focus.test.ts`):
  - Held keys pressed as a menu opens are queued until focus enters (`shared/ui/helpers/held-keys.ts`).
  - Menus, dialogs, popovers, comboboxes, and tooltips animate open but **close immediately** so fading overlays never swallow clicks.
  - `MenuTrigger` `focusKey` restores focus after an action moves its row (`shared/ui/helpers/focus-follows.ts`).
- **Popovers** cap width to `max-w-(--available-width)`; `Combobox` portals inside a `Drawer` so sibling controls stay accessible.
- **Dev workbench**: `/_dev/components` and `/_dev/prototypes` are gated behind `NODE_ENV !== "production"` and never bundled into `dist/web` (`404` in production).
