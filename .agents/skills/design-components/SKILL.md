---
name: design-components
description: Choosing, using, and building src/web/components/shell/ and ui/ controls — contracts, a11y names, WAI-ARIA patterns, /_dev/components check. Use when picking controls, editing shell/ or ui/, or fixing design-layer/patterns/names tests.
---

# Design components

Screens import **only** `src/web/components/shell/` (never `components/ui/` or `@base-ui/react`). Live catalog: `/_dev/components` under `bun run dev`. Rationale: `docs/design-components.md`.

| Need                                    | `src/web/components/shell/`                                                                                                                                                                                    |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Primary / other / icon action           | `Button` (`default`/`outline`/`ghost`/`destructive`), `IconButton` (`Hint` + `aria-label`)                                                                                                                     |
| Row menu / confirm / nav                | `Menu` (`onAction(value)`), `ContextMenu`, `ConfirmDialog` (`role="alertdialog"`), `RailItem`, `QuietLink`                                                                                                     |
| Pick one (few / form / addon / toolbar) | `Segmented` / `SingleChoice`, `Select` (`search`), `InputGroupSelect`, `FilterSelect`                                                                                                                          |
| Pick many (few / form / toolbar)        | `MultiChoice` + `ChipToggle`, `MultiSelect`, `FilterMultiSelect`                                                                                                                                               |
| Date / suggestions / caret / link       | `DateField`, `Combobox` (`container` inside `Drawer`), `CaretList`, `NoteLinkDialog`                                                                                                                           |
| Toggle / switch / check / input / tabs  | `Toggle`, `Switch`, `Checkbox`, `FormField` + `Input`/`Textarea`, `Tabs`                                                                                                                                       |
| Disclosure / list / card / labels       | `DisclosureButton`, `RailToggle`, `ShowAll`, `Row`, `ClickableCard` + `CoverButton`, `PageSection`, `SectionLabel`, `ListMessage`                                                                              |
| Loading / stale / failed / crash        | `Loading` (`shape`), `BusyScope`/`BusyBar`/`BusySeam`/`BusyBadge`/`BusyDim`/`Busy`, `FailedNotice`, `OfflineNotice`, `CrashScreen`, `NotFoundScreen`                                                           |
| Feedback & badges                       | `Button pending` + `ActionStatus`, `done()`/`handle()` toasts, `Notice` (`tone`: how an action went), `AlertCard` (`tone`: what stays wrong until fixed; `WarningCard` reads itself out), `Badge`, `MetaBadge` |

## Contracts & a11y

- **Props/slots/state:** `value`/`defaultValue`/`onValueChange`, `open`/`onOpenChange`, `disabled`, `invalid`, `destructive`, `render`, `onAction(value)`. Emit `pad-*` `data-slot`; expose only `data-open`, `data-checked`, `data-pressed`, `data-disabled`, `data-highlighted`, `data-orientation`, `data-current`, and ARIA (no Base UI attrs outside `ui/`).
- **Names (`test/e2e/names.test.ts`):** name every control, `PopoverContent` (`aria-label`), and `fieldset` uniquely per row/region; toggles keep one name (`"Pin"` + `aria-pressed`).
- **Inputs & overlays:** show constraints via `FormField` `hint` from `src/shared/*` constants + matching submit validation. Overlays animate open, close immediately; pass `focusKey` on `MenuTrigger` when actions move rows.

## Adding/changing a component

1. Wrap Base UI/shadcn in `components/ui/` (`bunx shadcn add <name> --dry-run`, `cn` from `@/web/lib/utils`, `pad-` `data-slot`, preserve `ui/` tweaks). Custom controls go in `shell/` when defaults fall short (`DateField`, selects, `CaretList`).
2. Update showcase in `src/web/components/dev/sections/`, slot check in `test/web/dev-workbench.test.tsx`, and `checkPattern` in `test/e2e/patterns.test.ts` (menu/dialog/popover/tabs/combobox/choice).
3. Inspect light/dark 320–2560 px at `/_dev/components`, then run:
   `bun test test/web/design-layer.test.tsx test/web/styles.test.ts test/web/dev-workbench.test.tsx test/architecture.test.ts test/e2e/patterns.test.ts test/e2e/contrast.test.ts test/e2e/names.test.ts test/e2e/dev-workbench.test.ts`
