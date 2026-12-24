---
name: design-components
description: Choosing, using, and building src/shared/ui/components/ and ui/ controls — contracts, a11y names, WAI-ARIA patterns, /_dev/components check. Use when picking controls, editing shared/ui/components/ or ui/, or fixing design-layer/patterns/names tests.
---

# Design components

Screens import **only** `src/shared/ui/components/` (never `shared/ui/primitives/` or `@base-ui/react`). Live catalog: `/_dev/components` under `bun run dev`. Rationale: `docs/design-components.md`.

| Need                                    | `src/shared/ui/components/`                                                                                                                                       |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Primary / other / icon action           | `Button` (`default`/`outline`/`ghost`/`destructive`), `IconButton` (`Hint` + `aria-label`)                                                                        |
| Row menu / confirm / nav                | `Menu` (`onAction(value)`), `ContextMenu`, `ConfirmDialog` (`role="alertdialog"`), `RailItem`, `QuietLink`                                                        |
| Pick one (few / form / addon / toolbar) | `Segmented` / `SingleChoice`, `Select` (`search`), `InputGroupSelect`, `FilterSelect`                                                                             |
| Pick many (few / form / toolbar)        | `MultiChoice` + `ChipToggle`, `MultiSelect`, `FilterMultiSelect`                                                                                                  |
| Date / suggestions / caret / link       | `DateField`, `Combobox` (`container` inside `Drawer`), `CaretList`, `NoteLinkDialog`                                                                              |
| Toggle / switch / check / input / tabs  | `Toggle`, `Switch`, `Checkbox`, `FormField` + `Input`/`Textarea`, `Tabs`                                                                                          |
| Disclosure / list / card / labels       | `DisclosureButton`, `RailToggle`, `ShowAll`, `Row`, `ClickableCard` + `CoverButton`, `PageSection`, `SectionLabel`, `ListMessage`                                 |
| Loading / stale / failed / crash        | `Loading` (`shape`), `BusyScope`/`BusyBar`/`BusySeam`/`BusyBadge`/`BusyDim`/`Busy`, `FailedNotice`, `OfflineNotice`, `CrashScreen`, `NotFoundScreen`              |
| Feedback & badges                       | `Button pending` + `ActionStatus`, `done()`/`handle()` toasts, `Notice`, `AlertCard`/`WarningCard` ([which](#telling-something-went-wrong)), `Badge`, `MetaBadge` |

## Telling something went wrong

Take the first that fits. `test/shared/ui/styles.test.ts` refuses an error in red text of its own.

1. **A field's value:** `FormField`'s error, under it.
2. **It stays until someone acts, or content is missing:** `AlertCard`. Also when it needs a title, a list or a button. `error` when the thing doesn't work until it is fixed, `warning` when it still does. One that appears by itself is `WarningCard`, which reads itself out. Inside a card, its small line: `Failed` or `Refused` (`notes/card-said.tsx`).
3. **How an action went, or why a control can't be used now:** `Notice`, one line beside it.
4. **An action whose place is gone:** a toast (`done()`/`handle()`).

## Contracts & a11y

- **Props/slots/state:** `value`/`defaultValue`/`onValueChange`, `open`/`onOpenChange`, `disabled`, `invalid`, `destructive`, `render`, `onAction(value)`. Emit `pad-*` `data-slot`; expose only `data-open`, `data-checked`, `data-pressed`, `data-disabled`, `data-highlighted`, `data-orientation`, `data-current`, and ARIA (no Base UI attrs outside `primitives/`).
- **Names (`test/e2e/names.test.ts`):** name every control, `PopoverContent` (`aria-label`), and `fieldset` uniquely per row/region; toggles keep one name (`"Pin"` + `aria-pressed`).
- **Inputs & overlays:** show constraints via `FormField` `hint` from `src/modules/*/domain/` constants + matching submit validation. Overlays animate open, close immediately; pass `focusKey` on `MenuTrigger` when actions move rows.

## Adding/changing a component

1. Wrap Base UI/shadcn in `shared/ui/primitives/` (`bunx shadcn add <name> --dry-run`, `cn` from `@/shared/ui/helpers/utils`, `pad-` `data-slot`, preserve `primitives/` tweaks). Custom controls go in `shared/ui/components/` when defaults fall short (`DateField`, selects, `CaretList`).
2. Update showcase in `src/app/ui/components/dev/sections/`, slot check in `test/app/ui/dev-workbench.test.tsx`, and `checkPattern` in `test/e2e/patterns.test.ts` (menu/dialog/popover/tabs/combobox/choice).
3. Inspect light/dark 320–2560 px at `/_dev/components`, then run:
   `bun test test/shared/ui/design-layer.test.tsx test/shared/ui/styles.test.ts test/app/ui/dev-workbench.test.tsx test/architecture.test.ts test/e2e/patterns.test.ts test/e2e/contrast.test.ts test/e2e/names.test.ts test/e2e/dev-workbench.test.ts`
