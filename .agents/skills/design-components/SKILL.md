---
name: design-components
description: Choosing, using, and building components in src/web/components/shell/ and ui/ — component selection table, prop/slot/state contracts, accessibility names, WAI-ARIA patterns, and /_dev/components workbench verification. Use when picking UI controls for a screen, modifying or adding a shell/ or ui/ primitive, or fixing design-layer, patterns, or names tests.
---

# Design components

Screens import **only** `src/web/components/shell/` — never `components/ui/`, never `@base-ui/react`. Inspect every component live at `/_dev/components` under `bun run dev`. Rationale: `docs/design-components.md`.

## Selecting a control

| Need                                    | Use from `src/web/components/shell/`                                                                                                                      |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Primary / other / icon action           | `Button` (`default`/`outline`/`ghost`/`destructive`), `IconButton` (bundles `Hint` + `aria-label`)                                                        |
| Row menu / confirm / nav                | `Menu` (`onAction(value)`), `ContextMenu`, `ConfirmDialog` (`role="alertdialog"`), `RailItem`, `QuietLink`                                                |
| Pick one (few / form / addon / toolbar) | `Segmented` / `SingleChoice`, `Select` (`search` for long lists), `InputGroupSelect`, `FilterSelect`                                                      |
| Pick many (few / form / toolbar)        | `MultiChoice` + `ChipToggle`, `MultiSelect`, `FilterMultiSelect`                                                                                          |
| Date / suggestions / caret / link       | `DateField`, `Combobox` (`container` inside `Drawer`), `CaretList`, `NoteLinkDialog`                                                                      |
| Toggle / switch / check / input / tabs  | `Toggle`, `Switch`, `Checkbox`, `FormField` + `Input`/`Textarea`, `Tabs`                                                                                  |
| Disclosure / list / card / labels       | `DisclosureButton`, `RailToggle`, `ShowAll`, `Row`, `ClickableCard` + `CoverButton`, `PageSection`, `SectionLabel`, `ListMessage`                         |
| Loading / stale / failed / crash        | `Loading` (with `shape`), `BusyScope`/`BusyBar`/`BusySeam`/`BusyBadge`/`BusyDim`/`Busy`, `FailedNotice`, `OfflineNotice`, `CrashScreen`, `NotFoundScreen` |
| Action feedback & badges                | `Button pending` + `ActionStatus`, `done()`/`handle()` toasts, `Notice` (`tone`), `Badge`, `MetaBadge`                                                    |

## Contracts & a11y

- **Props**: `value`/`defaultValue`/`onValueChange`, `open`/`onOpenChange`, `disabled`, `invalid`, `destructive`, `render`, `onAction(value)`.
- **Slots & state**: emit `pad-*` `data-slot`. Expose state only via `data-open`, `data-checked`, `data-pressed`, `data-disabled`, `data-highlighted`, `data-orientation`, `data-current`, and ARIA — never Base UI attributes outside `ui/`.
- **Names (`test/e2e/names.test.ts`)**: every control, `PopoverContent` (`aria-label`), and `fieldset` is named; unique per row/region; toggles keep one name (`"Pin"` + `aria-pressed`).
- **Input rules**: every constrained form input shows its rules via `FormField`'s `hint` prop, derived from shared constants in `src/shared/*`, with matching client-side validation on submit.
- **Overlays**: animate open, close immediately; pass `focusKey` on `MenuTrigger` when an action moves its row.

## Adding or changing a component

1. Wrap Base UI/shadcn primitives in `components/ui/` (run `bunx shadcn add <name> --dry-run`, point `cn` at `@/web/lib/utils`, prefix `data-slot` with `pad-`, preserve `ui/` adjustments). Build custom controls in `shell/` when platform/library defaults fall short (`DateField`, selects, `CaretList`).
2. Add/update its showcase in `src/web/components/dev/sections/` and slot assertion in `test/web/dev-workbench.test.tsx`.
3. Add `checkPattern` coverage in `test/e2e/patterns.test.ts` for any menu, dialog, popover, tabs, combobox, or choice.
4. Verify light/dark 320–2560 px at `/_dev/components`, then run:
   ```sh
   bun test test/web/design-layer.test.tsx test/web/styles.test.ts test/web/dev-workbench.test.tsx test/architecture.test.ts
   bun test test/e2e/patterns.test.ts test/e2e/contrast.test.ts test/e2e/names.test.ts test/e2e/dev-workbench.test.ts
   ```
