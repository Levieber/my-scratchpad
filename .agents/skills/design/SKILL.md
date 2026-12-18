---
name: design
description: Visual foundations of the my-scratchpad PWA — Warm Notebook tokens, colors, contrast, theme, typography, radius, spacing, focus rings, scrollbars, icons, phone-first rules, and busy-workspace limits. Use when designing or styling a screen, layout, header, toolbar, or theme; or when test/web/styles.test.ts fails.
---

# Design foundations

Visual tokens, rules, and limits for the PWA. For the workspace frame anatomy and busy-workspace interaction patterns, see [docs/design-system.md](../../../docs/design-system.md). Load `design-components` to pick or edit `shell/` controls, `prototype` for `/_dev/prototypes` sketches, and `design-audit` + `screenshots` before opening a PR.

## Three-layer boundary (enforced by tests)

1. **Tokens** (`src/web/index.css`): the only stylesheet. Semantic palette, `--radius`, type scale, focus utilities, scrollbars, column utilities.
2. **Primitives** (`src/web/components/ui/`): library adapters (shadcn on Base UI). Only `ui/` imports `@base-ui/react`.
3. **Design layer** (`src/web/components/shell/`): the **only** component folder screens import. Owns props, `pad-*` `data-slot` names, and `data-*` state attributes.

Feature components compose `components/shell/` and add layout only — **never** add hex colors, Tailwind palette colors (`bg-gray-100`), `rounded-[…]`, fixed `text-[…]`, custom `focus-visible:outline-*`, `underline`, or library state selectors (`test/web/styles.test.ts` fails if you do).

## Warm Notebook look

- **Sheets, not boxes**: content sits on `card` sheets with a soft `border-border` edge over `background`; the workspace rail sits on `rail`. Reserve `border-input` for interactive control edges (fields, toggles, outline buttons, open rows).
- **One primary action per screen**: at most one `default` (terracotta) `Button` per screen; every other action is `outline`, `ghost`, or a menu item.
- **Filters are segmented tracks**: `Segmented` (`foreground` fill on `muted` track); a `SegmentedItem` may carry a `primary` `mark` dot for a view's own layout.
- **Counts are quiet**: `text-xs text-muted-foreground tabular-nums` (`RailItem`'s `count`) — never badges, bold, or alert colors.
- **Diffs are GitHub's left bars**: 3 px left bar (`success` added, `destructive` + muted strikethrough removed); raw diff lines add `bg-diff-add` / `bg-diff-del` tints.
- **Grid cards are equal and bottom-anchored**: equal row height, metadata bottom-anchored (`mt-auto`) in at most two lines (optional strip of checklist progress + up to 2 tags + `+N`, hairline, fixed bottom bar).

## Color, contrast & theme

Never use hex values or Tailwind's built-in palette (`bg-gray-100`). `test/web/styles.test.ts` pins these exact values — update this table first if a value changes:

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

- **What a state takes** (one `Notice` or toast variant, never a new look): _working_ is `muted-foreground` with a spinning `Loader2Icon`; _success_ `success` with `CircleCheckIcon`; _warning_ `warning` with `TriangleAlertIcon` (offline has `WifiOffIcon`); _error_ `destructive` with `OctagonXIcon`. The color is on the icon only, the words stay in the text color, so a kind is told by its shape and its words as well as by color. Offline is a warning, in Trash, Shared, Agents, Settings and the sign-in screen; a wrong token or a refusal is an error.
- **Contrast (WCAG AA, `test/e2e/contrast.test.ts`)**: all text (including `muted-foreground`) ≥ 4.5:1; control edges (`border-input`, never `border-border`), chosen states (`foreground` fill with `background` text — never `accent` alone; underlined `foreground` for selected tabs), diff bars, and focus rings ≥ 3:1 in light and dark.
- **Theme**: System / Light / Dark (`ThemeSwitcher`, `lib/theme.ts` in `localStorage` → `data-theme` on `<html>`, absent for System). Custom `dark:` variant in `index.css` drives `:root { @variant dark { … } }`, `color-scheme`, Sonner `theme`, and `theme-color` metas. Re-render icons (`bun run build:icons`) if light `background` or `primary` changes.

## Radius, type & spacing

- **Radius** (from `--radius: 0.625rem` / 10 px; no `rounded-[…]`):
  - `rounded-sm` (6 px): inline code, menu item
  - `rounded-md` (8 px): buttons, fields, toggles, Read view box
  - `rounded-lg` (10 px): list rows, cards, sheets, board columns, embedded views
  - `rounded-xl` (14 px): dialogs
  - `rounded-full`: chips, pills, dots
- **Type** (system `font-sans` and `font-mono` only; all sizes in `rem` with `1.5` line height; no fixed `text-[…]`, relative `text-[0.9em]` for inline code is fine):
  - Tailwind scale (`text-xs` 12 px, `text-sm` 14 px, `text-base` 16 px; body is 15 px) + three custom roles: `text-title` (17 px, 16 px phone, `PageHeader` `h1`), `text-caption` (13 px, secondary lines/chips/editor toolbar), `text-label` (11 px uppercase labels/badges).
  - Register any new `text-*` role in **both** `index.css` and `cn` (`src/web/lib/utils.ts`; `test/web/utils.test.ts` checks parity so `cn` doesn't mistake it for a text color).
  - Fixed-height badges (`h-4`) use `leading-none` so text centers vertically.
- **Spacing**: `gap-1.5` (chips), `gap-2` (controls), `gap-2.5` (column blocks), `gap-6` (`gap-5` phone) between sections; `p-2.5` list row, `p-3` card, `p-4` (`p-3` phone) sheet; `--gutter` 20 px (16 px phone); rail items 30 px tall.

## Focus, scrollbars & icons

- **Focus**: full-strength 3 px `ring` halo via `focus-ring` (outside), `focus-ring-inset` (flush scroll rows), or `focus-ring-cover` (`::after` card/row cover) from `index.css`. No custom `focus-visible:outline-*`. Page `h1` takes arrival focus with `outline-none`.
- **Scrollbars**: thin `scrollbar`-colored thumbs globally (plus WebKit fallback behind `@supports not (scrollbar-color: auto)`). The page never scrolls; `Page` body and rail groups scroll inside `scroll-column` (`scrollbar-gutter-stable`), lined up with `aligned-column` headers/toolbars (`overflow-hidden flex-none`).
- **Icons**: `lucide-react` only (never text glyphs like `+`, `●`, `×`). Sizes: `size-4` controls/rail, `size-3.5` compact (`ThemeSwitcher`), `size-3` inline with `text-xs`. Icon-only buttons take `aria-label` + `Hint` (menu triggers `"Options for …"` / `"More actions"` excepted); decorative icons are `aria-hidden`.

## Phone-first rules & limits

- Lay out at **320 px first**, widen at `wide:` (721 px; exact complement is `max-wide:` in `index.css`). Hide mouse-only affordances behind `desktop-mouse:`.
- **No sideways scroll** at 320, 390, or 1280 px (wrap rows, truncate with `min-w-0`, grid tracks `minmax(0, 1fr)`).
- **Use the canvas on large screens**: workspace `Page width="wide"` screens fill the canvas beside the rail up to 2560 px; standalone `/s/:token` stays centred in `reading` (960 px); compact management lists use `list` (840 px).
- **Targets ≥ 24×24 px**; **inputs ≥ 16 px** (`1rem`, prevents iOS zoom); **text in `rem`**.
- **Fold, don't squeeze**: below `wide`, secondary header actions fold into `⋮`, rail becomes a left modal drawer, board columns stack, table rows render as cards.
- **Board columns**: ≥ 15 rem wide (16 rem inside notes); 5+ columns scroll sideways in their own row on laptops and fit from ~1500 px. Badges on cards stay one `MetaBadge` height on one line.

### Limits

| What                | How many                                     | Where                                     |
| ------------------- | -------------------------------------------- | ----------------------------------------- |
| Pinned notes        | 8 (API refuses 9th: `pinLimit`)              | `MAX_PINS`, `src/shared/pins.ts`          |
| A page of the list  | 50, then 50 more on scroll (`ListEnd`)       | `PAGE`, `hooks/search.hook.tsx`           |
| Tags shown as chips | 8 wide, 2 phone (measured 1 line) + selected | `components/notes/tag-chips.tsx`          |
| Spaces in a track   | 4 wide, 2 phone, then `FilterSelect`         | `components/notes/space-track.tsx`        |
| Saved views shown   | all, in the rail                             | `components/workspace/rail-views.tsx`     |
| Views / Spaces Home | 8 wide, 4 phone, then `ShowAll`              | `hooks/show-all.hook.ts`                  |
| Links under a note  | 8 wide, 4 phone, then `ShowAll` (max 30dvh)  | `hooks/show-all.hook.ts`                  |
| Pages under a page  | 200 latest; tree says so past that           | `MOST`, `hooks/pages.hook.ts`             |
| Children in rail    | 10 (sub-pages first + open note), "View all" | `RAIL_CHILDREN`, `lib/rail-tree.ts`       |
| Link picker choices | 50 ranked from 100 candidates                | `LINK_CHOICE_LIMIT`, `lib/link-picker.ts` |
| An embedded view    | its `limit` (10 by default)                  | `src/shared/embeds.ts`                    |
