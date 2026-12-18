---
name: design-components
description: Choosing, using, and building components in src/web/components/shell/ and ui/ — component selection table, prop/slot/state contracts, accessibility names, WAI-ARIA patterns, and /_dev/components workbench verification. Use when picking UI controls for a screen, modifying or adding a shell/ or ui/ primitive, or fixing design-layer, patterns, or names tests.
---

# Design components

Screens import **only** `src/web/components/shell/` — never `components/ui/`, never `@base-ui/react`, and never build one-off popover/search/list widgets in a feature folder. Full component catalog: `docs/design-components.md`. For tokens/frame/responsive rules, load `design`.

## Choosing a component

| User needs to…                                 | Use from `src/web/components/shell/`                                                                                                                                                                                                       |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Trigger the screen's single main action        | `Button` (`default`) or `PageHeader`'s `primary` action                                                                                                                                                                                    |
| Trigger any other action                       | `Button` (`outline`/`ghost`); `IconButton` for icon-only (bundles `Hint` + `aria-label`)                                                                                                                                                   |
| Pick an item action from a list                | `Menu` ("Options for …", items by `value`, `onAction(value)`); `ContextMenu` desktop shortcut                                                                                                                                              |
| Confirm an irreversible action                 | `ConfirmDialog` (`destructive`, `role="alertdialog"`)                                                                                                                                                                                      |
| Navigate inside the app                        | `RailItem` in rail; `QuietLink` / `QuietLinkButton` in chrome                                                                                                                                                                              |
| Pick one of a few (always one chosen)          | `Segmented` (filter track, layout); `SingleChoice` (theme)                                                                                                                                                                                 |
| Pick one in a form (compact or searchable)     | `Select` (omit `search` for short lists; pass `search` for long lists)                                                                                                                                                                     |
| Pick one attached to an input                  | `InputGroupSelect` (e.g. currency beside money input)                                                                                                                                                                                      |
| Filter a toolbar by one of many                | `FilterSelect` (`Space: … ⌄`, `Agent: … ⌄`, `Note: … ⌄`)                                                                                                                                                                                   |
| Pick any number of a few                       | `MultiChoice` + `ChipToggle`                                                                                                                                                                                                               |
| Pick several from a searchable list            | `MultiSelect` (form field) or `FilterMultiSelect` (toolbar chip, e.g. `TagPicker`)                                                                                                                                                         |
| Pick a calendar date                           | `DateField` (custom UTC calendar, keyboard grid nav, `locale`/`weekStart`)                                                                                                                                                                 |
| Type free text with live suggestions           | `Combobox` (focus-gated popup, closes immediately on blur; pass `container` inside a `Drawer`)                                                                                                                                             |
| Complete a token inline while typing           | `CaretList` (anchored to textarea caret, WAI-ARIA listbox)                                                                                                                                                                                 |
| Insert a note link with Space/tag filters      | `NoteLinkDialog` (`Mod+Shift+K` / `Browse all…`)                                                                                                                                                                                           |
| Toggle a state or setting                      | `Toggle` (pressed state like Pin); `Switch` (setting)                                                                                                                                                                                      |
| Agree to a form option                         | `Checkbox` with `label`                                                                                                                                                                                                                    |
| Enter text                                     | `FormField` wrapping `Input` or `Textarea`                                                                                                                                                                                                 |
| Switch what view is shown (not a value)        | `Tabs` (underlined `line` default)                                                                                                                                                                                                         |
| Show/hide adjacent content                     | `DisclosureButton` (`aria-expanded`); `RailToggle` for rail; `ShowAll` + `useShowAll` for lists                                                                                                                                            |
| Open an item from a list or grid               | `Row` (list), `ClickableCard` + `CoverButton` (card; inner clickables need `relative z-10`)                                                                                                                                                |
| Label a section or list state                  | `PageSection` / `SectionLabel`; `ListMessage` for empty/tail text                                                                                                                                                                          |
| Stand in for what isn't read yet               | `Loading` with a `shape`; never an empty message or a `0` before the query has data                                                                                                                                                        |
| Mark notes kept while another answer loads     | Nothing new: `NoteLayout` wraps every layout in `pad-notes-region` (`aria-busy`, dimmed, a bar at the top) when `Listed.stale`; a new list source sets `stale` from `useNotes`, never from `loading` (the next page is loading, not stale) |
| Say the app crashed, a page or note is missing | Nothing new: `ErrorBoundary` shows `CrashScreen` (Reload), `NotFoundScreen` is the whole screen of an unknown address, `UncaughtNotice` and `MissingNoteNotice` are `WarningCard`s; none offers Retry where asking again can't help        |
| Say a read failed, with Retry                  | Nothing new: `Loading` (and `Page`) show the one `FailedNotice` by themselves; a new screen waits on `Loading`, never on its own error text                                                                                                |
| Notify or display metadata                     | `Toaster` (toast); `Badge` / `MetaBadge`                                                                                                                                                                                                   |

## Contracts, state attributes & a11y names

- **Public prop vocabulary**: `value`/`defaultValue`/`onValueChange`, `open`/`onOpenChange`, `disabled`, `invalid`, `destructive`, `render` (element override), `onAction(value)` on `Menu`/`ContextMenu`.
- **Slots & state attributes**: every part emits a `pad-*` `data-slot`. Styles and tests read state **only** from `data-open`, `data-checked`, `data-pressed`, `data-disabled`, `data-highlighted`, `data-orientation`, `data-current`, and standard ARIA attributes. Never leak Base UI attributes (`data-popup-open`, `data-[state=…]`, `data-vertical`) outside `components/ui/`.
- **Accessible names (`test/e2e/names.test.ts`)**:
  - Every control is named (visible text or `aria-label` via `IconButton`'s `label`). Every `PopoverContent` requires `aria-label`; every `fieldset` group has a name.
  - Names must be **unique within a row** and **within a region outside rows** (e.g. `"Options for \"Trip\""`).
  - One verb per control in a row; **toggles keep one name** (`"Pin"` with `aria-pressed`, never `"Unpin"`).
- **Focus & overlays (`test/e2e/patterns.test.ts`, `focus.test.ts`)**:
  - Menus/dialogs/popovers/tooltips open animated but **close immediately** (no lingering `animate-out` swallowing clicks or delaying focus return).
  - If a menu action moves its trigger elsewhere (e.g. Pin, Move to), pass a stable `focusKey` to `MenuTrigger` so focus follows it.

## Checklist: adding or changing a `shell/` or `ui/` component

1. **Choose adapter vs custom**:
   - Wrap a Base UI/shadcn primitive in `src/web/components/ui/` when it already provides the accessible behavior (menus, dialogs, popovers, tooltips, checkboxes, switches, tabs, radio/toggle groups).
   - Build custom inside `src/web/components/shell/` (composing `shell/` primitives + pure helpers in `src/web/lib/`) when native or library controls fall short (`DateField`, `Select`/`MultiSelect` family, `CaretList`).
2. **If adding a shadcn primitive**:
   - Run `bunx shadcn add <name> --dry-run` first.
   - Point `cn` import to `@/web/lib/utils`, prefix every `data-slot` with `pad-`, absorb library quirks inside `ui/`/`shell/`, and expose a clean role API in `components/shell/`.
   - Preserve existing `ui/` adjustments (`Input`/`Textarea` ≥ 1rem, `Button`/`Toggle`/`Badge` `leading-none` + `[text-box:trim-both_cap_alphabetic]` vertical centering, `Toggle` solid pressed fill, `Button` reads `data-open`, `PopoverContent` `max-w-(--available-width)`, `OpenStateSlot` on popup triggers).
3. **Add workbench coverage**:
   - Add or update a showcase in `src/web/components/dev/sections/` demonstrating all states (`default`, `focus`, `open`, `empty`, `disabled`, `invalid`, `destructive`).
   - Add `pad-*` slot assertions in `test/web/dev-workbench.test.tsx`.
4. **Add WAI-ARIA pattern coverage**:
   - Any new menu, dialog, alertdialog, popover, tabs, combobox, or choice gets a `checkPattern` test in `test/e2e/patterns.test.ts`.
5. **Inspect & verify before PR**:
   - Open `/_dev/components` under `bun run dev` (or shoot via `scripts/screenshots.ts`), check light & dark from 320 px to 2560 px.
   - Run:
     ```sh
     bun test test/web/design-layer.test.tsx test/web/styles.test.ts test/web/dev-workbench.test.tsx test/architecture.test.ts
     bun test test/e2e/patterns.test.ts test/e2e/contrast.test.ts test/e2e/names.test.ts test/e2e/dev-workbench.test.ts
     ```
