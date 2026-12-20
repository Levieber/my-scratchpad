---
name: design
description: Visual foundations of the my-scratchpad PWA — Warm Notebook tokens, colors, contrast, theme, typography, radius, spacing, focus rings, scrollbars, icons, phone-first rules, and busy-workspace limits. Use when designing or styling a screen, layout, header, toolbar, or theme; or when test/web/styles.test.ts fails.
---

# Design foundations

Warm Notebook tokens, visual rules, and limits. Frame/busy patterns: `docs/design-system.md`. Controls: `design-components`. Audit: `design-audit`.

## Boundaries (`test/web/styles.test.ts`)

1. `src/web/index.css` — the only stylesheet (palette, radius, type, focus, scrollbar, column utilities).
2. `src/web/components/ui/` — library adapters (only `ui/` imports `@base-ui/react`).
3. `src/web/components/shell/` — the only component folder feature screens import (`pad-*` slots).

Never use hex colors, Tailwind palette colors (`bg-gray-100`), `rounded-[…]`, fixed `text-[…]`, custom `focus-visible:outline-*`, `underline`, or library state selectors outside `ui/`.

## Warm Notebook look & tokens

- Sheets sit on `card` (`border-border`) over `background`; rail sits on `rail`; interactive edges use `border-input`.
- At most **one primary (`default`) button per screen**; counts are quiet (`text-xs text-muted-foreground tabular-nums`); diffs use 3 px left bars (`success` / `destructive`).
- States (`Notice`/toast): icon carries color, words stay `foreground` — working `muted-foreground` (`Loader2Icon`), success `success` (`CircleCheckIcon`), warning `warning` (`TriangleAlertIcon`, offline `WifiOffIcon`), error `destructive` (`OctagonXIcon`).
- **Contrast (WCAG AA, `test/e2e/contrast.test.ts`)**: text ≥ 4.5:1; control edges, chosen states (`foreground` fill / `background` text), diff bars, and focus rings ≥ 3:1 in light and dark.

| Token                        | Light     | Dark      | Used for                                                                      |
| ---------------------------- | --------- | --------- | ----------------------------------------------------------------------------- |
| `background`                 | `#f6f4ef` | `#161513` | the page                                                                      |
| `rail`                       | `#efece5` | `#1c1a17` | the workspace rail                                                            |
| `card`                       | `#ffffff` | `#211f1c` | sheets, cards, the open row, the current place in the rail                    |
| `popover`                    | `#ffffff` | `#262320` | menus, popovers, dialogs                                                      |
| `foreground`                 | `#1c1917` | `#edeae4` | text; the fill of a chosen toggle, chip or segment                            |
| `muted`                      | `#ece8df` | `#292622` | a filter track, a board column, code, hover in the rail                       |
| `muted-foreground`           | `#5e584f` | `#a09a90` | secondary text, section labels, counts                                        |
| `border`                     | `#e3ded4` | `#322e29` | lines that separate: a sheet's edge, a toolbar's hairline                     |
| `input`                      | `#868076` | `#7e786e` | a control's edge (field, toggle, outline button), the open row's edge         |
| `primary`, `ring`            | `#b83d14` | `#f0884c` | the one main action, links, the focus ring                                    |
| `primary-foreground`         | `#ffffff` | `#161513` | text on `primary`                                                             |
| `accent` (= `secondary`)     | `#f8e8df` | `#38261c` | a tinted surface: a highlighted menu item, an agent's badge                   |
| `accent-foreground`          | `#9a3110` | `#f6a574` | text on `accent`                                                              |
| `destructive`                | `#b91c1c` | `#f87171` | delete, refusals and errors (a wrong token); a removed line's bar             |
| `success`                    | `#157347` | `#34d399` | online, a ticked task; an added line's bar; a highlight rule's `success` tone |
| `warning`                    | `#8a5a00` | `#fbbf24` | offline and what can't be done now; a highlight rule's `warning` tone         |
| `diff-add-bg`, `diff-del-bg` | 6%        | 8%        | raw diff line tint (`success` / `destructive` relative color)                 |
| `scrollbar`                  | `#cbc5ba` | `#4b4741` | scrollbar thumb (`index.css`, base layer)                                     |

`ThemeSwitcher` writes `data-theme` on `<html>` (absent for System). Re-run `bun run build:icons` if light `background` or `primary` changes.

## Radius, type, focus & phone-first

- **Radius**: `rounded-sm` (6 px, inline code/menu item), `rounded-md` (8 px, buttons/fields/toggles), `rounded-lg` (10 px, rows/cards/sheets/columns), `rounded-xl` (14 px, dialogs), `rounded-full` (chips/pills/dots).
- **Type**: system `font-sans`/`font-mono`, sizes in `rem` (`text-title`, `text-caption`, `text-label` registered in both `index.css` and `src/web/lib/utils.ts`). Fixed-height `h-4` badges use `leading-none`.
- **Focus & icons**: use `focus-ring`, `focus-ring-inset`, or `focus-ring-cover`. `lucide-react` only (no text glyphs); icon-only buttons need `aria-label` + `Hint`; decorative icons `aria-hidden`.
- **Phone-first**: design at **320 px**, breakpoint `wide:` (721 px) / `max-wide:`, hover-only behind `desktop-mouse:`. Zero sideways scroll at 320/390/1280 px (`min-w-0`, `minmax(0, 1fr)`). Targets ≥ 24×24 px; inputs ≥ `1rem` (prevents iOS zoom). Workspace screens use `Page width="wide"` up to 2560 px; `/s/:token` uses `reading` (960 px); compact lists use `list` (840 px).

## Limits

| What                | Limit                                     | Source                                    |
| ------------------- | ----------------------------------------- | ----------------------------------------- |
| Pinned notes        | 8 (`pinLimit` on 9th)                     | `MAX_PINS`, `src/shared/pins.ts`          |
| List page size      | 50 + 50 on scroll                         | `PAGE`, `hooks/search.hook.tsx`           |
| Tag chips           | 8 wide, 2 phone (1 line) + selected       | `components/notes/tag-chips.tsx`          |
| Space track         | 4 wide, 2 phone, else `FilterSelect`      | `components/notes/space-track.tsx`        |
| Home Views / Spaces | 8 wide, 4 phone, then `ShowAll`           | `hooks/show-all.hook.ts`                  |
| Links under a note  | 8 wide, 4 phone, then `ShowAll` (`30dvh`) | `hooks/show-all.hook.ts`                  |
| Rail tree children  | 10 (sub-pages first + open note)          | `RAIL_CHILDREN`, `lib/rail-tree.ts`       |
| Link picker         | 50 ranked from 100                        | `LINK_CHOICE_LIMIT`, `lib/link-picker.ts` |
| Embedded view       | `limit` (default 10)                      | `src/shared/embeds.ts`                    |
