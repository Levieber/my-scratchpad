# Design system

How the PWA looks and why, in one place: the tokens, the components built on them, the patterns for a busy scratchpad, and the checks that keep them from drifting. The mechanics of Tailwind and shadcn here (the build, the breakpoint, adding a component) are in "Styling the PWA" in [architecture.md](architecture.md).

Three layers, each built only on the one below:

1. **Tokens**: `src/web/index.css`, the only stylesheet. Colors, radii, text sizes, the focus ring, scrollbars, the content column.
2. **Primitives**: `src/web/components/ui/`, the library adapter (shadcn's components on Base UI today, plus `field.tsx`, `switch.tsx` and `render.tsx`). Only `components/ui/` imports `@base-ui/react`, and only the design layer imports `components/ui/` (`test/architecture.test.ts`). They read the tokens by shadcn's names and emit the app's `pad-*` `data-slot` names so no library's styles reach them.
3. **Design layer**: `src/web/components/shell/`, the only component folder screens import. It owns one component per role with props the app chose (`value`, `defaultValue`, `onValueChange`; `open`, `onOpenChange`; `disabled`; `destructive`; `render` to change the element; `Menu` items by `value` with `onAction(value)`), one state-attribute vocabulary (`data-open`, `data-checked`, `data-pressed`, `data-disabled`, `data-highlighted`, `data-orientation`), and absorbs every library quirk inside the layer (trigger `data-open` from Base UI's `data-popup-open`, `data-orientation` layout on tabs and vertical groups, `unknown` radio values, `dismissible` dialogs, held keys and focus-following triggers).

**Swapping the library under the layer** (Base UI today; ui-sdk at 1.0, or another) changes `src/web/components/ui/` (and its adapter wiring in `shell/` if needed) to keep `components/shell/`'s props, `pad-*` slots and state attributes. Screens don't change.

A feature component composes `components/shell/` and adds layout. It doesn't add a color, a radius, a text size, a focus style or a library state selector of its own: `test/web/styles.test.ts` fails if it does.

## Color

The palette is a set of variables named as shadcn names them, each mapped to a Tailwind color in `@theme inline`: `bg-card`, `text-muted-foreground`, `border-border` and so on. Never use a hex value or Tailwind's own palette (`bg-gray-100`).

| Role      | Token                                                  | Used for                                                                                                                   |
| --------- | ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| Page      | `background`, `foreground`                             | the page, body text                                                                                                        |
| Surface   | `card`, `popover`                                      | rows on hover, cards, menus, popovers                                                                                      |
| Quiet     | `muted`, `muted-foreground`                            | a board column, code; secondary text                                                                                       |
| Lines     | `border`, `input`                                      | dividers and cards; a control's edge (field, toggle, outline button), the open row's edge                                  |
| Brand     | `primary`, `ring`                                      | the one main action, links, the focus ring                                                                                 |
| Selected  | `foreground` on `background`, `accent` (= `secondary`) | a pressed toggle, a chosen chip or radio, a chosen tab's underline (`foreground`); the open menu trigger, hover (`accent`) |
| Status    | `destructive`, `success`                               | delete, errors, offline; online, a ticked task                                                                             |
| Scrollbar | `scrollbar`                                            | the thumb (`index.css`, base layer)                                                                                        |

**Contrast.** Both palettes hold WCAG AA where the browser paints them (`test/e2e/contrast.test.ts`): text at least 4.5:1 against what is behind it, `muted-foreground` included; and at least 3:1 for what identifies a control or its state: `input` against the page, cards and popovers (so a field's, toggle's or outline button's edge is `border-input`, never `border-border`), what marks a pressed toggle, a chosen radio or the selected tab, and the focus ring. `accent` is too close to the page to mark a state, so a chosen one is a solid `foreground` fill with `background` text (a toggle, a chip, a radio), and a selected tab is underlined in `foreground`. `border` is for lines that separate, which carry no meaning a person needs to see.

**Theme.** Each device picks System, Light or Dark (`ThemeSwitcher`, in the list's footer and in Settings under Appearance; `lib/theme.ts` keeps the choice in `localStorage`). The choice is `data-theme` on `<html>`, absent for System. The dark palette and Tailwind's `dark:` variant follow it through one custom variant in `index.css`: dark when `data-theme="dark"`, or when the device prefers dark and Light wasn't chosen. The dark values are written once, in `:root { @variant dark { … } }`. `color-scheme` changes with it, so native parts (scrollbars, date pickers) follow, and so do the toasts (`theme` on Sonner, `app.tsx`) and the browser's bar (`theme-color`, set by `lib/theme.ts`). The theme is applied in `main.tsx` before the first render: the CSP allows no inline script in the page's head, so a chosen theme that differs from the device's can show the device's for a frame on a slow load.

## Radius

One `--radius` (0.625rem, 10 px), scaled in `@theme inline`. shadcn's components read the same names.

| Class          | Size  | For                                                       |
| -------------- | ----- | --------------------------------------------------------- |
| `rounded-sm`   | 6 px  | small marks: inline code, a menu item                     |
| `rounded-md`   | 8 px  | controls: buttons, fields, toggles, the Read view's box   |
| `rounded-lg`   | 10 px | surfaces: list rows, cards, board columns, embedded views |
| `rounded-xl`   | 14 px | dialogs                                                   |
| `rounded-full` |       | chips and pills, dots                                     |

No `rounded-[…]` or radius of a component's own. (shadcn's Checkbox keeps its own 4 px: `ui/` is copied whole.)

## Type

Tailwind's scale (`text-xs` 12 px, `text-sm` 14 px, `text-base` 16 px; the body is 15 px), all in rem so the reader's text size applies, plus three roles it has no step for:

| Class          | Size  | For                                                                         |
| -------------- | ----- | --------------------------------------------------------------------------- |
| `text-title`   | 17 px | a page's title ("Scratchpad", "Settings"); tightened letter spacing         |
| `text-caption` | 13 px | the secondary line: previews, filter chips, the editor toolbar, the table   |
| `text-label`   | 11 px | small labels: a section's heading (uppercase), a badge inside the meta line |

Every size keeps a 1.5 line height (`--text-*--line-height`), so small chips stay 24 px tall. A size relative to the text around it (`text-[0.9em]` for inline code) is fine; a fixed one of a component's own (`text-[13px]`, `text-[0.8rem]`) is not. These three are registered with `cn` (`lib/utils.ts`). Without that, `cn` reads `text-caption` as a color and drops one of `text-caption` and `text-muted-foreground`. A new size goes in both places, and `test/web/utils.test.ts` checks that they match.

## Spacing

Tailwind's 4 px scale, in a few steps used the same way everywhere:

- `gap-1.5` between chips in a row, `gap-2` between controls, `gap-2.5` between the blocks of a column (search, filters, views, tags, list).
- `p-2.5` inside a list row, `p-3` inside a card, `p-4` inside a settings card (`p-3` on a phone).
- The content column's gutter: 12 px beside a note, 16 px on a phone, 20 px for the whole-screen list (`--gutter`).

## Focus

Every control shows the same ring: a 3 px halo of `ring` at full strength (shadcn's half strength fell under 3:1 against the page). shadcn's components have it built in. A control made here (a list row, a card's title, a tree node, an inline link) takes one of three utilities from `index.css`:

- `focus-ring`: the halo outside the element.
- `focus-ring-inset`: inside its edge, for a row flush with a scrolling list, whose edge would clip a halo.
- `focus-ring-cover`: on the `::after` that stretches a title's button over its whole card, list row or table row.

No `focus-visible:outline-*` of a component's own. A focusable region shows the ring too (the Read view's panel, the splitter).

## Scrollbars and scroll areas

Scrollbars are thin and take the palette's `scrollbar` color, light and dark: Tailwind's `scrollbar-thin scrollbar-thumb-scrollbar scrollbar-track-transparent` on every element, in the base layer.

The page itself never scrolls (the shell is one row, the screen's height). What is taller scrolls in its own column, and its scrollbar sits at that column's edge, beside what it scrolls:

- `scroll-column` (`index.css`): a `content-column` that scrolls, with a stable scrollbar gutter (`scrollbar-gutter-stable`), so nothing shifts when the list grows past the screen. It is positioned, so an `sr-only` label inside can't stretch the page. The list (`notes.tsx`) and Settings' page are each one.
- `aligned-column`: a column above or below a scroll column (the search, the footer). It keeps the same gutter, so its edges line up with the list's. Only a scroll container keeps a gutter, so it is `overflow-hidden` (and `flex-none`).

## Icons

`lucide-react` only; never a text glyph standing for an icon ("+", "●", "×").

- `size-4` (16 px) in controls, which shadcn's Button and Toggle give unasked; `size-3.5` in a compact control (the theme switcher); `size-3` inline with `text-xs` (the pin and agent marks in a note's meta line).
- An icon-only button has an `aria-label` and a `Hint`, which says the same or a little more. Base UI draws a tooltip for the eye only (no `role="tooltip"`, no `aria-describedby`), so the `aria-label` is what a screen reader hears. A menu trigger ("Options for …") is the exception: its menu says what it holds. A decorative icon is `aria-hidden`, or labelled where it carries meaning (Pinned).

## Components

- **One role, one component.** Two controls that do the same kind of thing look the same because they are the same component in `components/shell/`, not because their classes were copied: a class list repeated for a role becomes a part in `shell/`. Every part carries a `pad-*` `data-slot` name (never a bare library name) and exposes state only as `data-open`, `data-checked`, `data-pressed`, `data-disabled`, `data-highlighted` and `data-orientation`. `test/e2e/consistency.test.ts` compares what the browser draws (the footer's links) and checks a few roles' behaviour (every icon-only button has a tooltip; a toggle keeps its name).
- **Actions**: `Button` (`shell/button.tsx`: `default` for the one main action on a screen, `outline` for secondary ones, `ghost` in toolbars, `link` in the footer, `destructive` for delete/revoke, `render` to change the element) and `IconButton` (`shell/icon-button.tsx`, pairing an icon-only `Button` with its `Hint`, `label` and optional `keys`).
- **Chips** (`shell/chip.tsx`): `ChipToggle`, a pressed-or-not chip inside a `MultiChoice` (tags), and `ChipRadio`, one choice of several inside a `SingleChoice` (the filters, at `size="md"`). `ChipButton`, a dashed chip that does something rather than filtering ("All 62 tags", "+6 views", "Save this search", "Load more"). `ChipSelect`, a solid chip holding a setting's value, which opens its choices: a muted label, the value, a chevron (the board's "Columns status:… ⌄"). `ChipRemove`, a solid chip for part of the search that a press takes out, with a cross: the operators typed in the box that the other chips can't show (`in:`, `#status:*`, `#a|#b`, an exclusion, struck through; `notes/query-chips.tsx`). A saved view is a chip with its own menu (`views/view-chip.tsx`).
- **Quiet links** (`shell/quiet.tsx`): the app's own links outside a note, in the footer (Export, Settings, API), the breadcrumbs, subpages and "Linked from". Muted, faintly underlined, 24 px tall. `QuietLink` is an `<a>` (going somewhere: a real address, so it opens in a new tab too), `QuietLinkButton` a `<button>` (running code, or opening a note in the app); both look the same. `QuietButton` is the quiet action beside them ("Subpage", "Open as search"). A link inside a note is the note's: `text-primary`, solid for an address, dotted for another note (`markdown-elements.tsx`). Nothing else is underlined (`styles.test.ts`).
- **Toggles**: `Toggle` (`shell/toggle.tsx`), `MultiChoiceItem` and `SingleChoiceItem` (`shell/choice.tsx`) look pressed the same way everywhere: a solid `foreground` fill with `background` text, inverted in dark; muted text when off. The look is set once in `ui/toggle.tsx`, and the chips use it too; a use never restyles `aria-pressed` or `aria-checked` (`styles.test.ts`). A toggle keeps one name, pressed or not: the state is `aria-pressed` / `data-pressed`, so the editor's Pin is "Pin" and pressed, never "Unpin".
- **Badges**: `Badge` (`shell/badge.tsx`) and `MetaBadge` (`shell/meta-badge.tsx`), a size down from `Badge` for a line of small text (reference, an agent's name, the current revision); an outline one is muted.
- **Section labels**: `SectionLabel` (`text-label`, semibold, uppercase, wide tracking, muted): the list's "Pinned" and "Today", the board's columns.
- **Rows to pick from**: `Row`, flat until hovered, a card's surface while it is the one open (`current`): a note in the list, a page in the tree, a revision in History. The table's rows stay table rows (a border on a `<tr>` needs another border model).
- **Cards that open something**: `ClickableCard` with a `CoverButton`, whose `::after` stretches over the card (and over a list row or a table row: their titles are one too), so a click anywhere opens it. Something else clickable inside (a `NoteMenu`, the page a note is under) sits above it (`relative z-10`). The title's button is a target's height (24 px) even on one line.
- **A list's own words**: `ListMessage` for what a list says in place of its items, or after them ("No matches.", "The 200 most recently changed…").
- **Showing and hiding**: `DisclosureButton`, a ghost `Button` with `aria-expanded` that stays flat while expanded (unlike popup triggers, which carry `data-open` while their popup is open): the note list beside the editor, the pages under a page. Its icon says the state.
- **Shortcuts**: `Hint`'s `keys` (`"Mod+B"`), drawn as `Kbd` in the tooltip (`shell/hint.tsx`, with `TooltipProvider`); `Mod` is ⌘ on a Mac and Ctrl elsewhere (`lib/keys.ts`, which also writes the search's placeholder).
- **Choices**: `SingleChoice` with `SingleChoiceItem`s when one is always chosen (the theme, the layout, each filter, the board's "Columns from"): a radio group, so a screen reader says "1 of 5". `MultiChoice` with `MultiChoiceItem`s for a multi-select row or column (tags). Both use `value`/`defaultValue`/`onValueChange`, are one tab stop with arrow keys inside, and handle `orientation="vertical"` inside the layer. `Checkbox` (`shell/checkbox.tsx`) and `Switch` (`shell/switch.tsx`) take `value`/`defaultValue`/`onValueChange` and an optional associated `label`. `Tabs` (`shell/tabs.tsx`) aren't a choice of a value but of what is shown: they are underlined (`TabsList`'s `line` look, its default), and handle `data-orientation` inside the layer.
- **Overlays**: `Popover` (`shell/popover.tsx`, requiring `aria-label` on `PopoverContent`) for a small form or a list to pick from; `Combobox` (`shell/combobox.tsx`) for what the search box's word could become (nothing highlighted until an arrow key, so Enter and typing stay the box's); `Menu` (`shell/menu.tsx`, whose `MenuItem`s carry `value` and dispatch through `onAction(value)`, with `destructive`, `MenuCheckboxItem`, `MenuRadioGroup`, `MenuSub`); `Dialog` (`shell/dialog.tsx`, with `dismissible={false}` for blocking dialogs); `ConfirmDialog` (`shell/confirm-dialog.tsx`, `role="alertdialog"`, with `destructive` and `onConfirm`); tooltips through `Hint` / `IconButton`; `Toaster` (`shell/toaster.tsx`) for toasts.
- **Overlays behave as their WAI-ARIA pattern says** (`test/e2e/patterns.test.ts`):
  - Keys pressed as a menu opens are held until focus is in it, then replayed there (`lib/held-keys.ts`, wired in `ui/dropdown-menu.tsx`): Base UI moves focus a frame after opening, and Enter then ArrowDown at once would otherwise move nothing.
  - Menus, dialogs, popovers and tooltips open with an animation but close at once: while one faded out it still took clicks and read as open, and focus came back to its trigger only when it had gone; a tooltip shown again while it faded stayed where its control had been, if the control had moved (a layout picker's arrows change the layout, which moves the picker).
  - When a menu's action draws its trigger again elsewhere (Pin moves a note into Pinned, Move to into another column), focus follows it there: `MenuTrigger` takes `focusKey` (what it stands for, `note-menu:<id>` in `NoteMenu`), and the menu then returns focus to that trigger only, so Base UI never hands it to what had it before (`ui/dropdown-menu.tsx`, `lib/focus-follows.ts`).
- **Fields and text inputs**: `FormField` (`shell/form-field.tsx`, wrapping `ui/field.tsx` with `label`, `labelHidden`, `error`, `inline`), around `Input` or `Textarea` (`shell/text-input.tsx`, with `value`/`defaultValue`/`onValueChange`), never under 1rem.
- **Popovers** are never wider than the room beside their trigger (`max-w-(--available-width)`, which Base UI measures), in `ui/popover.tsx` itself.

## Patterns for a busy scratchpad

- **Long lists load as they scroll.** The list asks for 50 notes, then 50 more as its end comes within a screen of view (`ListEnd`: an `IntersectionObserver` on the "Load more" button, rooted in the list's scroll area). The button stays, for the keyboard and wherever the observer doesn't fire, and a `Loading…` status says when a page is on its way. Every layout that lists the search's notes (list, grid, table, board) ends with it.
- **A row of chips shows a few, and the rest are one chip away.** Tags show the most used (8 where the list is a wide screen, 4 on a phone and in the column beside a note), plus the selected ones wherever they rank (`visibleFirst`, `lib/listing.ts`). Every tag is in the tag picker, a popover that finds them by typing (`matchTags`) and stays open while several are picked. Saved views work the same way (6 and 3, with the view in force always shown), with the rest behind "+N views".
- **A note's title keeps the editor's top row.** On a wide screen the note's actions (Reference, Pin, Share, History, Delete) are buttons beside it; below `wide` they are one "More actions" menu (`editor-menu.tsx`), since the buttons would split the row at 390 px and couldn't fit it at 320 (`test/e2e/layout.test.ts`).
- **A page's links never take its editor's room.** Subpages and "Linked from" sit under the editor in one area at most 30% of the screen tall, which scrolls past that (`editor.tsx`): dozens of them on a phone would otherwise squeeze the editor to nothing.
- **A note names the page it is under**, leading its meta line (the table: under its title) in the list, grid, board and table, wherever they are shown, and opens it (`ParentPage`); the pages tree shows where a note sits already. Only that page, never the whole path, so the line stays one line on a phone; nothing for a note at the top, or under the note an embedded view is in. Its title is what a list read already holds, else read once per page (`useParentTitles`, once for the whole layout), never once per row, and kept current by the lists' poll. A shared note's page names none: a visitor isn't told where a note lives (`sharedListed` sends no place).
- **A pinned note is a row like any other**, with its preview and meta line, wherever the list is: pinned is where it is listed, not a smaller kind of note. A full set of pins (8) can push the latest notes below a phone's first screen.
- **Empty, loading and offline are states, not afterthoughts**: "No matches." / "No notes yet.", `Loading…` at the list's end, "offline" in the footer with the edits waiting to sync.

### Limits

| What                | How many                                                     | Where                              |
| ------------------- | ------------------------------------------------------------ | ---------------------------------- |
| Pinned notes        | 8 (the API refuses a 9th: `pinLimit`)                        | `MAX_PINS`, `src/shared/pins.ts`   |
| A page of the list  | 50, then 50 more each time                                   | `PAGE`, `hooks/search.hook.tsx`    |
| Tags shown as chips | 8 wide, 4 on a phone or beside a note, plus selected ones    | `components/notes/tag-chips.tsx`   |
| Saved views shown   | 6 wide, 3 on a phone or beside a note, plus the one in force | `components/views/saved-views.tsx` |
| Pages under a page  | the 200 latest; the tree says so past that                   | `MOST`, `hooks/pages.hook.ts`      |
| An embedded view    | its `limit` (10 by default)                                  | `src/shared/embeds.ts`             |

## Checked, not just written

- `test/architecture.test.ts`: only `components/ui/` imports `@base-ui/react`, and only `components/shell/` (the design layer) imports `components/ui/`.
- `test/web/styles.test.ts`, on the compiled CSS and the components' class lists: the radius scale comes from `--radius`; no `rounded-[…]`, fixed `text-[…]`, `focus-visible:outline-*`, `aria-pressed:*` or `underline` outside the design system's own files; no library state selectors (`data-popup-open`, `data-[state=…]`, `aria-expanded:`, `data-vertical:`, `data-horizontal:`) outside the design layer; every `data-slot` in `src/web/` uses the `pad-` prefix; the focus utilities exist; scrollbars are thin and themed in both palettes, and the scroll and aligned columns keep a gutter; every class of the app's own is in Tailwind's canonical form (`canonicalizeCandidates`, what its editor extension suggests), so a newer utility replaces an arbitrary value; the CSS is compiled by the Tailwind `package.json` pins; text in rem; fields at least 1rem; every size of Button, Toggle, Switch and the chips at least 24 px.
- `test/web/design-layer.test.tsx` and `test/e2e/design-layer.test.ts`: every role in `components/shell/` renders with `pad-*` slots and the app's prop and state-attribute vocabulary (`data-open`, `data-checked`, `data-pressed`, `data-disabled`, `data-highlighted`, `data-orientation`).
- `test/web/utils.test.ts`: `cn` keeps every size `index.css` adds beside a text color.
- `test/e2e/scroll.test.ts`: the list scrolls in its column (no wider than it, its scrollbar drawn), its rows end where the search's row does, and Settings scrolls in one place, never the page. The test browser draws scrollbars (headless Chrome hides them), so their gutters are measured.
- `test/e2e/busy.test.ts`: 120 notes load by scrolling, the tag picker finds and stacks tags, views past the first few are one chip away, and chips keep to two lines on a phone.
- `test/e2e/consistency.test.ts`: the footer's three links draw the same (size, weight, color, underline, height); the editor's Pin keeps its name when pressed; the board's Columns picker has a chip's shape; a pinned row matches any other, in the whole-screen list and beside an open note; every icon-only button in the list, a note and Settings shows a tooltip on hover.
- `test/e2e/theme.test.ts`: Dark and Light override the device and are remembered, System gives the choice back to the device, the browser's bar follows, and the footer holds the switcher at 320 px.
- `test/e2e/layout.test.ts` and `layouts.test.ts`: no sideways scroll, 24 px targets and 16 px fields at 320, 390 and 1280 px.
- `test/e2e/patterns.test.ts`: every menu (a note's, the editor's, a view's), dialog and alert dialog (delete, share, token, the view dialogs), popover (tag picker, Save this search, the board's Columns), History's tabs, the radio groups (theme, layout, filters), the share dialog's checkbox and the search's combobox hold their WAI-ARIA pattern: roles, names, states and keys, checked by `checkPattern` from `@ui-sdk/core/testing`, bundled with `Bun.build` and served from the app's origin (`test/e2e/a11y.ts`). Where the app departs from the checker on purpose (a view's Rename… moves focus into its dialog; the token dialog can't be dismissed), the test expects exactly that problem and says why.
- `test/e2e/focus.test.ts`: Pin and Unpin from a note's menu by keyboard leave focus on its Options in its new place; opened at Settings, Back to notes and a note opened from Shared land where they should; Enter then an arrow with no wait reaches the item on a note's menu (and on the board's Move to submenu, `layouts.test.ts`).
- `test/e2e/contrast.test.ts`: on the list, a note (with History) and Settings, in light and dark, text at least 4.5:1, and control edges, state fills and edges, and the focus ring at least 3:1, measured on what the browser paints.
- `test/e2e/names.test.ts`: on the list, grid, table, board and pages, with a note's menu open, no two controls in a row (or a region, outside a row) share an accessible name, read from Chrome's accessibility tree.
