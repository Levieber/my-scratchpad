# Design system

How the PWA looks and why, in one place: the **Warm Notebook** look, the **1 + 3 Hybrid** workspace every screen sits in, the components chosen by what a person needs to do, and the checks that keep them from drifting. The mechanics of Tailwind and shadcn here (the build, the breakpoint, adding a component) are in "Styling the PWA" in [architecture.md](architecture.md). The decisions behind it are issue #112's.

Three layers, each built only on the one below:

1. **Tokens**: `src/web/index.css`, the only stylesheet. Colors, radii, text sizes, the focus ring, scrollbars, the content column.
2. **Primitives**: `src/web/components/ui/`, the library adapter (shadcn's components on Base UI today, plus `field.tsx`, `switch.tsx` and `render.tsx`). Only `components/ui/` imports `@base-ui/react`, and only the design layer imports `components/ui/` (`test/architecture.test.ts`). They read the tokens by shadcn's names and emit the app's `pad-*` `data-slot` names so no library's styles reach them.
3. **Design layer**: `src/web/components/shell/`, the only component folder screens import. It owns one component per role with props the app chose (`value`, `defaultValue`, `onValueChange`; `open`, `onOpenChange`; `disabled`; `destructive`; `render` to change the element; `Menu` items by `value` with `onAction(value)`), one state-attribute vocabulary (`data-open`, `data-checked`, `data-pressed`, `data-disabled`, `data-highlighted`, `data-orientation`), and absorbs every library quirk inside the layer (trigger `data-open` from Base UI's `data-popup-open`, `data-orientation` layout on tabs and vertical groups, `unknown` radio values, `dismissible` dialogs, held keys and focus-following triggers). It also owns the frame: `Workspace`, `WorkspaceRail` and the `Page*` parts.

**Swapping the library under the layer** (Base UI today; ui-sdk at 1.0, or another) changes `src/web/components/ui/` (and its adapter wiring in `shell/` if needed) to keep `components/shell/`'s props, `pad-*` slots and state attributes. Screens don't change.

A feature component composes `components/shell/` and adds layout. It doesn't add a color, a radius, a text size, a focus style or a library state selector of its own: `test/web/styles.test.ts` fails if it does.

## The look: Warm Notebook

A notebook on a desk: warm linen paper and terracotta ink in light, warm charcoal and amber in dark. It is quiet so that the notes are what is seen, and it is the same across what people use the scratchpad for: writing and blogging, finances, tasks, general notes.

- **Sheets, not boxes.** What is read or written sits on a `card` sheet with a soft `border-border` edge, never the heavier `border-input`, which is a control's. The page around it is `background`, the rail a step back (`rail`).
- **One primary action per screen**: the one `default` (terracotta) button, such as New, Save or Import. Every other action is `outline`, `ghost` or a menu item. A second filled button makes both look less important.
- **Filters are segmented tracks**: `Segmented`, a `SingleChoice` drawn as one muted track whose chosen segment is filled (`foreground` on `background`), rather than a row of separately bordered ovals: the notes' Author (Anyone / Me / Agents), their Space (All / each Space / No space, shown when the search holds two to choose between; past a few, a picker: [below](#patterns-for-a-busy-scratchpad)), and the Layout picker's icons. A `SegmentedItem` may carry a `mark`, a `primary` dot under it whether chosen or not: the view's own layout, which its name also says ("Board (the view's)").
- **Counts are quiet**: every count beside a place (Agents, Shared, Trash, a view) is the same `text-xs` muted, tabular figure (`RailItem`'s `count`). None is a badge, a color or bold, so none of them looks like an alert.
- **Diffs are GitHub's left bars** (History, #114; Agents, #30). Rendered **Changes** keep the prose clean and mark a changed block with a 3 px left bar: `success` for added; `destructive` plus a muted strikethrough for removed. A compact row shows what changed in the title and tags. Raw **Diff** lines get the same 3 px bar, a quiet line-number and `+`/`−` gutter, and a whisper of a row tint (`bg-diff-add`, `bg-diff-del`). The bar says added or removed, and the tint is only there to help the eye follow a line.
- **Cards in a grid are equal and bottom-anchored**: a row of cards stretches to one height, and each card's metadata sits at its bottom (`mt-auto`) in two lines at most. Above a hairline goes an optional strip: checklist progress and up to 2 tags, with `+N` for the rest. Below it goes a fixed bar: the parent page and an agent badge on the left; the pin and share marks and the relative time on the right.

## Color

The palette is a set of variables named as shadcn names them, each mapped to a Tailwind color in `@theme inline`: `bg-card`, `text-muted-foreground`, `border-border` and so on. Never use a hex value or Tailwind's own palette (`bg-gray-100`).

| Token                        | Light     | Dark      | Used for                                                                                                                                      |
| ---------------------------- | --------- | --------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `background`                 | `#f6f4ef` | `#161513` | the page                                                                                                                                      |
| `rail`                       | `#efece5` | `#1c1a17` | the workspace rail                                                                                                                            |
| `card`                       | `#ffffff` | `#211f1c` | sheets, cards, the open row, the current place in the rail                                                                                    |
| `popover`                    | `#ffffff` | `#262320` | menus, popovers, dialogs                                                                                                                      |
| `foreground`                 | `#1c1917` | `#edeae4` | text; the fill of a chosen toggle, chip or segment                                                                                            |
| `muted`                      | `#ece8df` | `#292622` | a filter track, a board column, code, hover in the rail                                                                                       |
| `muted-foreground`           | `#5e584f` | `#a09a90` | secondary text, section labels, counts                                                                                                        |
| `border`                     | `#e3ded4` | `#322e29` | lines that separate: a sheet's edge, a toolbar's hairline                                                                                     |
| `input`                      | `#868076` | `#7e786e` | a control's edge (field, toggle, outline button), the open row's edge                                                                         |
| `primary`, `ring`            | `#b83d14` | `#f0884c` | the one main action, links, the focus ring                                                                                                    |
| `primary-foreground`         | `#ffffff` | `#161513` | text on `primary`                                                                                                                             |
| `accent` (= `secondary`)     | `#f8e8df` | `#38261c` | a tinted surface: a highlighted menu item, an agent's badge                                                                                   |
| `accent-foreground`          | `#9a3110` | `#f6a574` | text on `accent`                                                                                                                              |
| `destructive`                | `#b91c1c` | `#f87171` | delete, errors, offline; a removed line's bar                                                                                                 |
| `success`                    | `#157347` | `#34d399` | online, a ticked task; an added line's bar                                                                                                    |
| `diff-add-bg`, `diff-del-bg` | 6%        | 8%        | a raw diff line's tint: `success` or `destructive` at that alpha (relative color: Tailwind gives `color-mix` over a `var()` a solid fallback) |
| `scrollbar`                  | `#cbc5ba` | `#4b4741` | the thumb (`index.css`, base layer)                                                                                                           |

`test/web/styles.test.ts` holds these values, so a palette change is a decision written here first.

**Contrast.** Both palettes meet WCAG AA where the browser paints them (`test/e2e/contrast.test.ts`). Text, `muted-foreground` included, is at least 4.5:1 against what is behind it. Whatever identifies a control or its state is at least 3:1: `input` against the page, cards and popovers (so the edge of a field, toggle or outline button is `border-input`, never `border-border`), what marks a pressed toggle, a chosen radio or the selected tab, a diff's left bar, and the focus ring. `accent` is too close to the page to mark a state, so a chosen one is a solid `foreground` fill with `background` text (a toggle, a chip, a radio, a segment), and a selected tab is underlined in `foreground`. `border` is for lines that separate, which carry no meaning a person needs to see.

**Theme.** Each device picks System, Light or Dark (`ThemeSwitcher`, in the rail's footer and in Settings under Appearance; `lib/theme.ts` keeps the choice in `localStorage`). The choice is `data-theme` on `<html>`, absent for System. The dark palette and Tailwind's `dark:` variant follow it through one custom variant in `index.css`: dark when `data-theme="dark"`, or when the device prefers dark and Light wasn't chosen. The dark values are written once, in `:root { @variant dark { … } }`. `color-scheme` changes with it, so native parts (scrollbars, date pickers) follow, and so do the toasts (`theme` on Sonner, `app.tsx`) and the browser's bar (`theme-color`, the two metas in `index.html`, set by `lib/theme.ts`). The manifest and the icons (`public/`) carry the light `background` and `primary`; `bun run build:icons` re-renders the PNGs after a change. The theme is applied in `main.tsx` before the first render: the CSP allows no inline script in the page's head, so a chosen theme that differs from the device's can show the device's for a frame on a slow load.

## Radius

One `--radius` (0.625rem, 10 px), scaled in `@theme inline`. shadcn's components read the same names.

| Class          | Size  | For                                                               |
| -------------- | ----- | ----------------------------------------------------------------- |
| `rounded-sm`   | 6 px  | small marks: inline code, a menu item                             |
| `rounded-md`   | 8 px  | controls: buttons, fields, toggles, the Read view's box           |
| `rounded-lg`   | 10 px | surfaces: list rows, cards, sheets, board columns, embedded views |
| `rounded-xl`   | 14 px | dialogs                                                           |
| `rounded-full` |       | chips and pills, dots                                             |

No `rounded-[…]` or radius of a component's own. (shadcn's Checkbox keeps its own 4 px: `ui/` is copied whole.)

## Type

The system's own faces, so the app reads like the device it is on, and loads no font: `font-sans` is `ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`, and `font-mono` (code, the raw diff, a share link) is `ui-monospace, "SF Mono", "JetBrains Mono", Menlo, monospace`.

Tailwind's scale (`text-xs` 12 px, `text-sm` 14 px, `text-base` 16 px; the body is 15 px), all in rem so the reader's text size applies, plus three roles it has no step for:

| Class          | Size  | For                                                                              |
| -------------- | ----- | -------------------------------------------------------------------------------- |
| `text-title`   | 17 px | a page's title (`PageHeader`'s `h1`, 16 px on a phone); tightened letter spacing |
| `text-caption` | 13 px | the secondary line: previews, filter chips, the editor toolbar, a section's text |
| `text-label`   | 11 px | small labels: a section's or rail group's label (uppercase), a badge             |

Every size keeps a 1.5 line height (`--text-*--line-height`), so small chips stay 24 px tall. A size relative to the text around it (`text-[0.9em]` for inline code) is fine; a fixed one of a component's own (`text-[13px]`, `text-[0.8rem]`) is not. These three are registered with `cn` (`lib/utils.ts`). Without that, `cn` reads `text-caption` as a color and drops one of `text-caption` and `text-muted-foreground`. A new size goes in both places, and `test/web/utils.test.ts` checks that they match.

## Spacing and density

Tailwind's 4 px scale, in a few steps used the same way everywhere. The density is a notebook's, not a dashboard's: room between parts, little inside them.

- `gap-1.5` between chips in a row, `gap-2` between controls, `gap-2.5` between the blocks of a column (search, filters, views, tags, list), `gap-6` between a page's sections (`gap-5` on a phone).
- `p-2.5` inside a list row, `p-3` inside a card, `p-4` inside a sheet (`p-3` on a phone).
- A page's gutter (`--gutter`): 20 px, 16 px on a phone (`Page`).
- Rail items are 30 px tall, which keeps a rail of a dozen places on one screen while staying above the 24 px target.

## The workspace: 1 + 3 Hybrid

One frame for every screen: a **workspace rail** beside **one page**, and a **Home** hub as the front door.

```
wide (≥ 721 px)                                phone (320 px)
┌────────────┬───────────────────────────────┐ ┌──────────────────────┐
│ Scratchpad │ ☰  Title             ⋯   New  │ │ ☰  Title       ⋮ New │
│ [Search…]  │ [filter track] [tags] [layout]│ │ [filters, wrapped]   │
│ Home       │───────────────────────────────│ │──────────────────────│
│ VIEWS      │                               │ │ stacked sections     │
│ PAGES      │   the page's column           │ │ and rows             │
│            │   (reading, list or full)     │ │                      │
│ Agents   3 │                               │ │                      │
│ Shared   2 │                               │ │                      │
│ Trash    3 │                               │ │                      │
│ Settings   │                               │ │                      │
│ ● online ◐ │                               │ │                      │
└────────────┴───────────────────────────────┘ └──────────────────────┘
```

- **`Workspace`** (`shell/workspace-rail.tsx`, `pad-workspace`): the frame, a row the screen's height. It holds whether the rail is collapsed (wide) or open as a drawer (phone), which the rail and its toggle both read.
- **`WorkspaceRail`** (`pad-rail`, an `aside` named "Workspace", on the `rail` surface): capture and search at the top (`header`: the brand, New and the search; on a phone the page keeps a search of its own too, in its toolbar beside the results, and Enter in the drawer's closes the drawer onto them; Ctrl+K reaches the last one shown, the drawer's while it is open). Below that is the navigation, a `nav` named "Workspace navigation": Home (`lead`), the `RailGroup`s that grow (Views, the Pages tree), then, under a hairline, the utility links (`utilities`: Agents, Shared, Trash, Settings). Only the groups scroll (`pad-rail-groups`), so opening a page never moves what is above or below it; Home and the utility links keep the gutter of their scrollbar, so every row lines up and none shifts when it appears. In a window under 34rem tall (`short:`, a phone on its side) that would leave the groups a sliver, so there the navigation scrolls as one. Last comes the status, the version and the theme switcher (`footer`). The app's rail is `components/workspace/app-rail.tsx`: Views (All notes and every saved view, with its layout's icon, its menu and how many notes it finds, from `GET /api/notes/count`), Pages (the pages at the top, each opening onto what is under it), then Shared (with active share count), Trash (with deleted items count), Settings, Export and API. From `wide` up it sits beside the page and collapses for focus. Below `wide` it is a drawer behind ☰: a modal dialog sliding in from the left, so focus stays inside it and Escape or a tap outside closes it. Going somewhere closes it too.
- **`RailGroup`** (`pad-rail-group`): a `fieldset` named by its uppercase label (Views, Pages), or an unlabelled first block (Home), which is no group: a group without a name says nothing. The label is a `DisclosureButton` that shows and hides what it holds (`open`, `onOpenChange`), named by the label alone and described by its `count` (the saved views, the pages at the top). Each is open until this device collapses it (`useRailGroup`, kept in `localStorage`).
- **`RailItem`** (`pad-rail-item`, `shell/rail-item.tsx`): a `Row` drawn as a link, with its icon, its name and an optional `count` (`pad-rail-count`, the quiet figures), which is the link's description (`aria-describedby`), not part of its name, so the name stays put as the count moves. In a tree it takes `before` (its `DisclosureButton`) and `after` (its menu): beside the link, since a link can't hold a button, in one entry (`pad-rail-entry`) that is the row. Such an entry shows its whole name in a hint, on hover and focus, while the rail cuts it short. `RailButton` (`pad-rail-button`) is an action drawn as a place (Export). Its `href` is the real address, so it opens in a new tab too; its `onClick` routes inside the app (`preventDefault`, then `go()`), so a click never reloads the page. The place open now is `current`, which sets `aria-current="page"` and `Row`'s `data-current`, so it is drawn as the open row is: a `card` surface inside a `border-input` edge, semibold, its icon in `primary`.
- **`RailBranch`** (`pad-rail-branch`, `shell/rail-branch.tsx`): what is under an entry of the rail's tree, half a rem further in, behind a `border-border` line down its side. Past five levels it indents no more, so names keep their room. `RailMore` (`pad-rail-more`) ends one that shows only some of its notes, as a quiet link to the rest.
- **`RailToggle`**: what leads a page's header while the rail is there. On a wide screen it is "Hide sidebar"/"Show sidebar" (`aria-expanded`); on a phone it is "Open navigation" (☰). A page reads `useWorkspace()`: whether the rail is beside it now (`railBeside`, so the notes' header offers New when it isn't) and `closeDrawer()`, for a drawer action that isn't a `RailItem`.
- **Home** (`/`): the front door (`HomePage`, `Page width="wide"`) at the top of the rail, above Views and Pages. It opens with a quick-search bar (`Search notes, spaces, or views…` + `Mod+K`) that focuses the rail's search on desktop or jumps to `/notes` search on a phone, followed by three `PageSection`s stretching across the full canvas: **Spaces** (non-deleted notes tagged `#space`, pinned first then latest descendant activity; 2-column grid at 320–721 px, 4-column grid from `lg:` up to 2560 px, a few until "Show all", equal-height bottom-anchored `ClickableCard`s showing description, descendant count, latest activity and optional checklist progress when the Space note itself has tasks, or an empty state with `New space`), **Views** (quick-jump `LinkButton` pills for All notes at `/notes` and the saved views with their layout icons, a few until "Show all"), and **Recent** (latest updated notes through `NoteLayout`). All notes lives at `/notes`, while legacy `/?note=…`, `/?q=…`, `/?view=…` and `/?layout=…` addresses continue to open that note or notes view cleanly. Every view or note opened from Home gets the **full canvas** as one `Page`.

Where it stands: Home (`/`), All notes (`/notes`), the note editor, History, Shared (`/shared`), Trash (`/trash`) and Settings (`/settings`) are all `Page width="wide"` screens filling the canvas beside the rail (#112–#115, #26). `NotesPage` has its title (All notes, a view's name, or Search), Save view while a search has no view, New when the rail isn't beside it, and the toolbar (`NotesToolbar`). Its header, toolbar and body span the full canvas beside the rail (`wide`) in every layout, so switching layouts never moves the title or the controls, and grids, lists, tables, boards and pages stretch naturally across large screens. An open note takes the canvas beside the rail too (`wide`), with a header (its breadcrumbs on a line of their own, then `RailToggle` first on `wide:`, Back, title, actions), one `card` sheet holding its quiet tags bar, underlined `Read | Write` tabs and text, bounded subpages/backlinks, and a full-width status footer (its History is a `Page` of its own, `wide`: `← Back to note`, breadcrumbs above the title, `Restore this version` ("Restore" on a phone) as outline while the rail holds New and primary when it doesn't, a labelled revisions list beside one unified `card` sheet where the page has 40rem for both, whatever the rail takes, and above it otherwise). Settings focuses on Appearance, Data and About (with OpenAPI docs) on Warm Notebook `card` sheets. A standalone shared note (`/s/:token`, with no rail) renders as a Warm Notebook `card` reading sheet in the centred `reading` column (960 px). #30 adds Agents.

### Page parts (`shell/page.tsx`)

- **`Page`** (`pad-page`, the `main`): its `header`, an optional `toolbar`, then its body (`pad-page-body`), the page's one `scroll-column`; with `keepPlace`, a page that comes back with the same value returns where its body was scrolled (the notes' list after a note took the canvas, for the same search). The three share `--column` and `--gutter`, so their edges line up, and the page itself never scrolls. `width` sets the column: `reading` (960 px: standalone `/s/:token` reading sheet, wide enough for embedded views while staying centred), `list` (840 px: compact management lists) or `wide` (`none`, full canvas width beside the rail: Home, notes in every layout, the note editor, History, Shared, Trash, Settings — workspace screens that fill the canvas beside the rail without floating in a narrow centred box).
- **`PageHeader`** (`pad-page-header`): `leading` (a `RailToggle`, or an `IconButton` back), optional `breadcrumbs` (quiet links, in a `nav` named "Breadcrumbs", on one line above the title's row at every width), and the `title`. The title is the page's `h1`: it names the tab (`Title · Scratchpad`, the app's name kept last whatever header came before) and takes focus on arrival, so a screen reader says where the person landed. `actions` (`value`, `label`, `short` for what a phone's button shows of a long label, `icon`, `primary`, `destructive`, `disabled`, dispatched through `onAction(value)`) are buttons beside the title on a wide screen. Below `wide`, all but the primary one fold into one "More actions" `⋮` menu, which a 320 px row has room for.
- **`PageToolbar`** (`pad-page-toolbar`): a `fieldset` named by its `aria-label`, between the header and the body. It holds what shapes the list: the filter tracks, the tag chips and the layout picker. Its rows wrap and a hairline (`border-border`) closes it off.
- **`PageSection`** (`pad-page-section`): a `section` named by its uppercase `SectionLabel` (an `h2`, its `id` given or one of its own), with an optional description in `text-caption` muted, then its content. Settings' parts are `PageSection`s (`SettingsSection` adds the line that says why they can't be used offline).

## Choosing a component

| The person needs to…                   | Use                                                              |
| -------------------------------------- | ---------------------------------------------------------------- |
| do the screen's main thing             | the one `Button` (`default`), or `PageHeader`'s `primary` action |
| do something else                      | `Button` `outline` or `ghost`; `IconButton` with an icon only    |
| do one of several things to an item    | `Menu` ("Options for …"), items by `value`                       |
| confirm something that can't be undone | `ConfirmDialog` (`destructive`)                                  |
| go to another place in the app         | `RailItem` in the rail; `QuietLink` in the chrome                |
| pick one of a few, always one chosen   | `Segmented` (a filter track, the layout); `SingleChoice` (theme) |
| pick any number of a few               | `MultiChoice` (tags); `ChipToggle` inside it                     |
| pick from many, by typing              | `Popover` with a list (tags, Spaces); `Combobox` for the search  |
| switch one thing on or off             | `Toggle` (a pressed state, like Pin); `Switch` for a setting     |
| agree to one option in a form          | `Checkbox` with its `label`                                      |
| type a value                           | `FormField` around `Input` or `Textarea`                         |
| choose what is shown, not a value      | `Tabs` (Read / Changes / Diff)                                   |
| show or hide something beside it       | `DisclosureButton` (`aria-expanded`); `RailToggle` for the rail  |
| see the rest of a list kept to a few   | `ShowAll` with `useShowAll` ("Show all 36", "Show less")         |
| open one item from a list or grid      | `Row` (a list), `ClickableCard` + `CoverButton` (a card)         |
| read where a part of the page begins   | `PageSection` on a page; `SectionLabel` inside a list            |
| be told that something happened        | `Toaster` (a toast); `ListMessage` for a list's own words        |
| see a status or a mark                 | `Badge`, `MetaBadge`                                             |

## Names: every control findable

People and agents (through the accessibility tree) find a control by its name, so:

- **Every control is named**: its text, or an `aria-label` when it is an icon (`IconButton`'s `label`). A popover's content has an `aria-label`, a group (`fieldset`) its label.
- **A name is unique in its row** (a list row, a card, a table row) **and in its region outside rows** (`test/e2e/names.test.ts`). Repeated controls carry their item: "Open …", "Options for "…"", "Restore …".
- **One verb per control in a row**: "Open" opens, "Options for" opens the menu, and no two controls in a row share a verb.
- **A toggle keeps its name**: its state is `aria-pressed`, `aria-checked` or `aria-expanded`, never a new name ("Pin", pressed; not "Unpin"). A disclosure that says what it will do ("Hide sidebar") is the exception, and `aria-expanded` still says the state.
- **The title says where you are**: every page's `h1` (from `PageHeader`) and `document.title` name it; the rail marks it with `aria-current="page"`.

## State: read it from the design layer's attributes

A style or a test reads a part's state only from the attributes the design layer sets: `data-open` (a popup or its trigger), `data-checked`, `data-pressed`, `data-disabled`, `data-highlighted`, `data-orientation`, and the ARIA states the browser speaks (`aria-pressed`, `aria-checked`, `aria-selected`, `aria-expanded`, `aria-current`). A library's own (`data-popup-open`, `data-[state=…]`, `data-vertical`) never leaves `components/ui/`. Only the design layer styles from the ARIA states (the chips' `aria-pressed:`); a screen never restyles them (`styles.test.ts`), and a state of the layer's own has its attribute (`Row`'s `data-current`, which a rail item's `aria-current` comes with).

## Phone first: 320 px, up to a large screen

Every screen is laid out at 320 px first, then widened at `wide:` (721 px). `max-wide:` is its exact complement, a custom variant in `index.css` (`not all and (min-width: 721px)`): Tailwind's own is `max-width: 720.999px`, which Chrome rounds to 721 px, so at exactly 721 px both held. Things that only work with a mouse hide behind `desktop-mouse:`.

- **No sideways scroll** at 320, 390 or 1280 px: rows wrap, text truncates, a grid track is `minmax(0, 1fr)`.
- **Use the canvas on a large screen**: past 1280 px, workspace screens (`Page`'s `wide`: Home, notes in every layout, the note editor, History, Shared, Trash, Settings) fill the canvas beside the rail so headers stay anchored to the rail and Spaces grids, lists, tables, boards, settings cards and editors use the available width. Standalone reading pages (`/s/:token`, without the rail) stay centred in the `reading` column (960 px).
- **Targets at least 24 px** in both directions; **fields at least 16 px** (iOS zooms into smaller ones).
- **One scroll per thing**: the page never scrolls; a `Page`'s body (or a list's `scroll-column`) does, with its scrollbar beside it.
- **Fold, don't squeeze**: below `wide`, a header's secondary actions become the `⋮` menu, the rail a drawer, a board's columns a stack, a table's rows cards.
- **Text stays in rem**, so the reader's text size applies.

### Screen sizes

A screen is checked from the smallest phone to the largest monitor, not only where it was built. Each size catches what the others don't:

| Size (CSS px) | Stands for                       | What breaks there first                                                                                   | Checked by                                                          |
| ------------- | -------------------------------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| 320 × 568     | the smallest phone               | sideways scroll, titles squeezed by what sits beside them, controls that don't fold                       | `layout.test.ts`, `layouts.test.ts`, the drawer's tests             |
| 390 × 844     | a common phone                   | the same, with real content lengths; the drawer and the `⋮` menu                                          | the same tests; a PR's phone screenshot                             |
| 720 / 721     | the `wide` breakpoint, each side | the rail switching between drawer and beside, the header's actions folding                                | `workspace.test.ts` (the rail at each side); by hand for what folds |
| 1280 × 800    | a laptop                         | the reference desktop: the rail beside the page, the toolbar on one row, columns lining up                | most e2e tests (`app.open(1280)`); a PR's desktop screenshot        |
| 1920 × 1080   | a desktop monitor                | layouts that fail to stretch or leave awkward empty margins beside the rail                               | a PR's screenshots when a change touches width or layout            |
| 2560 × 1440   | a large monitor                  | the same, worse: content artificially squeezed into a narrow centred column instead of filling the canvas | `workspace.test.ts`, `note-page.test.ts` (wide pages fill canvas)   |

- A change to what the PWA shows is looked at in every row of the table before it is called done, light and dark when it has colors of its own. Where a row has no automated check, the PR's screenshots or its Notes say it was looked at.
- It is looked at busy as well as tidy: a change to the navigation, a list, a toolbar, a layout, a header or Home is also seen in the busy workspace, with `bun run screenshots:busy` ([screenshots.md](screenshots.md#a-busy-workspace)).
- A width rule (a `Page`'s `width`, a cap, a column) gets an e2e assertion at the sizes where it changes behaviour: at 1280 px and at 2560 px for a cap, at 320 px for what folds.
- Large-screen shots are taken at `scale: 1`: at 2× a 2560 px screen is a 5120 px picture.

## Focus

Every control shows the same ring: a 3 px halo of `ring` at full strength (shadcn's half strength fell under 3:1 against the page). shadcn's components have it built in. A control made here (a list row, a card's title, a tree node, a rail item, an inline link) takes one of three utilities from `index.css`:

- `focus-ring`: the halo outside the element.
- `focus-ring-inset`: inside its edge, for a row flush with a scrolling list, whose edge would clip a halo.
- `focus-ring-cover`: on the `::after` that stretches a title's button over its whole card, list row or table row.

No `focus-visible:outline-*` of a component's own. A focusable region shows the ring too (the Read view's panel). A page's `h1` takes focus on arrival without a ring (`outline-none`): it is a landing point, not a control.

## Scrollbars and scroll areas

Scrollbars are thin and take the palette's `scrollbar` color, light and dark: Tailwind's `scrollbar-thin scrollbar-thumb-scrollbar scrollbar-track-transparent` on every element, in the base layer. A browser that doesn't read `scrollbar-color` (Safari before 26.2) gets the same bar from WebKit's `::-webkit-scrollbar` pseudo-elements, behind `@supports not (scrollbar-color: auto)`: 10 px, a rounded thumb in that color on a transparent track. Phones keep their own overlay bars.

The page itself never scrolls (the shell is one row, the screen's height). What is taller scrolls in its own column, and its scrollbar sits at that column's edge, beside what it scrolls:

- `scroll-column` (`index.css`): a `content-column` that scrolls, with a stable scrollbar gutter (`scrollbar-gutter-stable`), so nothing shifts when the list grows past the screen. It is positioned, so an `sr-only` label inside can't stretch the page. A `Page`'s body is one: the notes' list scrolls in it, as Settings does, and so does the rail's list of places (`pad-rail-groups`).
- `aligned-column`: a column above or below a scroll column (`PageHeader`, `PageToolbar`). It keeps the same gutter, so its edges line up with the list's. Only a scroll container keeps a gutter, so it is `overflow-hidden` (and `flex-none`).

## Icons

`lucide-react` only; never a text glyph standing for an icon ("+", "●", "×").

- `size-4` (16 px) in controls and rail items, which shadcn's Button and Toggle give unasked; `size-3.5` in a compact control (the theme switcher); `size-3` inline with `text-xs` (the pin and agent marks in a note's meta line).
- An icon-only button has an `aria-label` and a `Hint`, which says the same or a little more. Base UI draws a tooltip for the eye only (no `role="tooltip"`, no `aria-describedby`), so the `aria-label` is what a screen reader hears. A menu trigger ("Options for …", "More actions") is the exception: its menu says what it holds. A decorative icon is `aria-hidden`, or labelled where it carries meaning (Pinned).

## Components

- **One role, one component.** Two controls that do the same kind of thing look the same because they are the same component in `components/shell/`, not because their classes were copied: a class list repeated for a role becomes a part in `shell/`. Every part carries a `pad-*` `data-slot` name (never a bare library name) and exposes state only as `data-open`, `data-checked`, `data-pressed`, `data-disabled`, `data-highlighted` and `data-orientation`. `test/e2e/consistency.test.ts` compares what the browser draws (the rail's Settings, Export and API) and checks a few roles' behaviour (every icon-only button has a tooltip; a toggle keeps its name).
- **The frame**: `Workspace`, `WorkspaceRail`, `RailGroup`, `RailItem`, `RailButton`, `RailToggle` and `Page`, `PageHeader`, `PageToolbar`, `PageSection` (above, "The workspace").
- **Actions**: `Button` (`shell/button.tsx`: `default` for the one main action on a screen, `outline` for secondary ones, `ghost` in toolbars, `link` for an inline action, `destructive` for delete/revoke, `render` to change the element) and `IconButton` (`shell/icon-button.tsx`, pairing an icon-only `Button` with its `Hint`, `label` and optional `keys`, which it also says as `aria-keyshortcuts`, spelled by `ariaKeysOf` in `lib/keys.ts`). `RowMenuButton` (`shell/menu.tsx`) is what a row's menu trigger renders (a note's, a saved view's): always there on a touch screen, shown on the row's hover or focus with a mouse.
- **Chips** (`shell/chip.tsx`): `ChipToggle`, a pressed-or-not chip inside a `MultiChoice` (tags). `ChipButton`, a dashed chip that does something rather than filtering ("All 62 tags", "Load more"). `ChipSelect`, a solid chip holding a setting's value, which opens its choices: a muted label, the value, a chevron (the board's "Columns status:… ⌄", the notes' "Space: All ⌄"). `ChipRemove`, a solid chip for part of the search that a press takes out, with a cross: the operators typed in the box that the other chips can't show (`in:`, `#status:*`, `#a|#b`, an exclusion, struck through; `notes/query-chips.tsx`). A saved view is a place in the rail, with its own menu (`views/view-menu.tsx`).
- **Quiet links** (`shell/quiet.tsx`): the app's own links outside a note: the breadcrumbs, subpages and "Linked from", and the version in the rail's footer. Muted, faintly underlined, 24 px tall. `QuietLink` is an `<a>` (going somewhere: a real address, so it opens in a new tab too), `QuietLinkButton` a `<button>` (running code, or opening a note in the app); both look the same. `QuietButton` is the quiet action beside them ("Subpage", "Open as search"). A link inside a note is the note's: `text-primary`, solid for an address, dotted for another note (`markdown-elements.tsx`). Nothing else is underlined (`styles.test.ts`).
- **Toggles**: `Toggle` (`shell/toggle.tsx`), `MultiChoiceItem` and `SingleChoiceItem` (`shell/choice.tsx`) look pressed the same way everywhere: a solid `foreground` fill with `background` text, inverted in dark; muted text when off. The look is set once in `ui/toggle.tsx`, and the chips use it too; a use never restyles `aria-pressed` or `aria-checked` (`styles.test.ts`). A toggle keeps one name, pressed or not: the state is `aria-pressed` / `data-pressed`, so the editor's Pin is "Pin" and pressed, never "Unpin".
- **Badges**: `Badge` (`shell/badge.tsx`) and `MetaBadge` (`shell/meta-badge.tsx`), a size down from `Badge` for a line of small text (an agent's name, the current revision); an outline one is muted, and a `muted` one is a quiet pill for what is listed rather than flagged (a tag in the table), beside which an agent's tinted badge still stands out.
- **Section labels**: `SectionLabel` (`text-label`, semibold, uppercase, wide tracking, muted): the list's "Pinned" and "Today", the board's columns, a `PageSection`'s heading (the Pages layout's "Pages · N"), a `RailGroup`'s label, and the table's column names, drawn the same way.
- **Rows to pick from**: `Row`, flat until hovered, a card's surface while it is the one open (`current`): a note in the list, a revision in History. A `framed` `Row` is a sheet all along, its edge lifting on hover and marked while open as a card's is: a page in the Pages layout, each level inset under its page, with how many pages are under it (or, with none, when it changed) at its end, under the title on a phone. The table's rows stay table rows (a border on a `<tr>` needs another border model) inside one framed sheet (`pad-table`): a `card` surface in a soft `border-border` edge, the column names on a `muted` band, rows split by hairlines, tags as `muted` `MetaBadge`s and an agent author as its badge.
- **Cards that open something**: `ClickableCard` with a `CoverButton`, whose `::after` stretches over the card (and over a list row or a table row: their titles are one too), so a click anywhere opens it. Something else clickable inside (a `NoteMenu`, the page a note is under) sits above it (`relative z-10`). The title's button is a target's height (24 px) even on one line.
- **A list's own words**: `ListMessage` for what a list says in place of its items, or after them ("No matches.", "The 200 most recently changed…").
- **Showing and hiding**: `DisclosureButton`, a ghost `Button` with `aria-expanded` that stays flat while expanded (unlike popup triggers, which carry `data-open` while their popup is open): the pages under a page (in the rail and the Pages layout), the rail (`RailToggle`). Its icon says the state; an icon-only one takes a `label`, its name and tooltip, as `IconButton` does. `ShowAll` (`shell/show-all.tsx`) is one that says it in words: "Show all 36", then "Show less".
- **Shortcuts**: `Hint`'s `keys` (`"Mod+B"`), drawn as `Kbd` in the tooltip (`shell/hint.tsx`, with `TooltipProvider`); `Mod` is ⌘ on a Mac and Ctrl elsewhere (`lib/keys.ts`, which also writes the search's placeholder).
- **Choices**: `SingleChoice` with `SingleChoiceItem`s when one is always chosen (the theme, the layout, each filter, the board's "Columns from"): a radio group, so a screen reader says "1 of 5". `Segmented` with `SegmentedItem`s (`pad-segmented`, `pad-segment`) is one drawn as a filter track (each filter, the layout). `MultiChoice` with `MultiChoiceItem`s for a multi-select row or column (tags). Both use `value`/`defaultValue`/`onValueChange`, are one tab stop with arrow keys inside, and handle `orientation="vertical"` inside the layer. `Checkbox` (`shell/checkbox.tsx`) and `Switch` (`shell/switch.tsx`) take `value`/`defaultValue`/`onValueChange` and an optional associated `label`. `Tabs` (`shell/tabs.tsx`) aren't a choice of a value but of what is shown: they are underlined (`TabsList`'s `line` look, its default), and handle `data-orientation` inside the layer.
- **Overlays**: `Popover` (`shell/popover.tsx`, requiring `aria-label` on `PopoverContent`) for a small form or a list to pick from; `Combobox` (`shell/combobox.tsx`) for what the search box's word could become (nothing highlighted until an arrow key, so Enter and typing stay the box's); `Menu` (`shell/menu.tsx`, whose `MenuItem`s carry `value` and dispatch through `onAction(value)`, with `destructive`, `MenuCheckboxItem`, `MenuRadioGroup`, `MenuSub`); `Dialog` (`shell/dialog.tsx`, with `dismissible={false}` for blocking dialogs); `ConfirmDialog` (`shell/confirm-dialog.tsx`, `role="alertdialog"`, with `destructive` and `onConfirm`); tooltips through `Hint` / `IconButton`; `Toaster` (`shell/toaster.tsx`) for toasts.
- **Overlays behave as their WAI-ARIA pattern says** (`test/e2e/patterns.test.ts`):
  - Keys pressed as a menu opens are held until focus is in it, then replayed there (`lib/held-keys.ts`, wired in `ui/dropdown-menu.tsx`): Base UI moves focus a frame after opening, and Enter then ArrowDown at once would otherwise move nothing.
  - Menus, dialogs, popovers and tooltips open with an animation but close at once: while one faded out it still took clicks and read as open, and focus came back to its trigger only when it had gone; a tooltip shown again while it faded stayed where its control had been, if the control had moved (a layout picker's arrows change the layout, which moves the picker).
  - When a menu's action draws its trigger again elsewhere (Pin moves a note into Pinned, Move to into another column), focus follows it there: `MenuTrigger` takes `focusKey` (what it stands for, `note-menu:<id>` in `NoteMenu`), and the menu then returns focus to that trigger only, so Base UI never hands it to what had it before (`ui/dropdown-menu.tsx`, `lib/focus-follows.ts`).
- **Fields and text inputs**: `FormField` (`shell/form-field.tsx`, wrapping `ui/field.tsx` with `label`, `labelHidden`, `error`, `inline`), around `Input` or `Textarea` (`shell/text-input.tsx`, with `value`/`defaultValue`/`onValueChange`), never under 1rem.
- **Popovers** are never wider than the room beside their trigger (`max-w-(--available-width)`, which Base UI measures), in `ui/popover.tsx` itself.

## Patterns for a busy scratchpad

Six notes hide what a hundred break, so a screen is tested and looked at in both. The busy workspace is one seed (`test/e2e/busy-seed.ts`): 10 Spaces, 12 views, 8 pins, a Space with dozens of notes under it, a note six pages deep, a long tail of tags.

- **Long lists load as they scroll.** The list asks for 50 notes, then 50 more as its end comes within a screen of view (`ListEnd`: an `IntersectionObserver` on the "Load more" button, rooted in the list's scroll area). The button stays, for the keyboard and wherever the observer doesn't fire, and a `Loading…` status says when a page is on its way. Every layout that lists the search's notes (list, grid, table, board) ends with it.
- **A row of chips shows a few, and the rest are one chip away.** Tags show the most used (8 on a wide screen, 2 on a phone, so the toolbar keeps to a few lines), plus the selected ones wherever they rank (`visibleFirst`, `lib/listing.ts`). Every tag is in the tag picker, a popover that finds them by typing (`matchTags`) and stays open while several are picked. Saved views are the rail's places, every one of them: the rail scrolls, and the view in force is its current place.
- **A few Spaces are a track, more are a picker.** Up to 4 in the search (2 on a phone), the Space filter is a `Segmented` track whose names are cut short rather than run off it; past that, a `ChipSelect` ("Space: Engineering ⌄") on the Author track's row opening a popover that finds them by typing (`SpacePicker`). A choice pressed, or Enter, closes it; the arrow keys choose and leave it open. Without a search every Space is a choice; with one, those of the notes loaded so far.
- **Home is an overview.** Its Spaces and its views stop at 8 (4 on a phone), in their own order, so Recent is near; "Show all 12 views" shows the rest until one leaves the page, which keeps no preference: each is in the rail or a search away.
- **A page in the rail shows ten of its notes, its sub-pages first**, each kind by title (`railChildren`, `lib/rail-tree.ts`), so one busy page never pushes the others off the screen. The open note, or the page it is under, is always one of them: past the tenth, it takes the last place. "View all 49 in Engineering →" opens the rest as the list (`in:<id>`), counting what that finds, at any depth.
- **The toolbar folds on a phone.** `NotesToolbar`: the search (unless the rail beside the page holds it), then the Author and Space tracks and the Layout picker, then the tags, the operators typed in the search and the Columns of a Board or Sections.
- **A group over its limit warns, in `destructive`.** A Board's column or a Sections group with `limit` shows its count as `3 / 2`; over it, the count turns `destructive` with a warning icon, and a line under the heading says by how much. It never stops a note going in. A group showing only its `latest` ends with "All N in Done →", the search narrowed to the group and opened as a list. Every row wraps; a phone shows the table as the list and stacks a board's columns.
- **A board keeps its headings and its sideways scrollbar on the screen.** From `wide` up it takes the room its page has left (`pad-board`, 20rem at least) instead of growing with its cards: each column's cards scroll under its heading, and the columns scroll sideways under them all. In rows by Space the rows scroll together, under headings that stick. So the next notes load as any column nears its end (`useColumnsEnd`), and a note closed again returns each column to its place (`data-keep-scroll`, in `useKeptPlace`). A phone stacks the columns and a note wraps them, as tall as they are.
- **A note reads on one sheet.** Its header (`pad-note-header`) spans the canvas beside the rail: its breadcrumbs on a line of their own, then one row of the rail toggle at `wide:` (matching `PageHeader`), Back, the title and its actions. Below it one `card` sheet in a soft `border-border` edge (`pad-note-sheet`) fills the canvas (`wide`), holding the quiet borderless tags field and the underlined `Read | Write` tabs on a bar along its top, then the text. Neither Read nor Write draws a frame of its own inside it: the sheet is the frame. Subpages and Linked from come under the sheet, scrolling past `30dvh` (`pad-note-links`), and a full-width footer with a top hairline says who made it, when, and the save state (`test/e2e/note-page.test.ts`).
- **Breadcrumbs keep to one line, above the title.** At every width, in a note's header and in `PageHeader`: beside the actions, at 721 px with the rail open, they would leave the title nothing. However deep the note, they say where it starts and what it is right under: past two pages, `Trail` (`editor/page-links.tsx`) shows the first and the last, and a `…` menu between them ("Hidden pages in path") holds the rest in order. Where those two don't fit either, the last is cut short first (`test/e2e/busy.test.ts`).
- **A note's title keeps the editor's top row.** On a wide screen the note's actions (Pin, Share, History, Delete) are buttons beside it, History and Shared without their words where the rail leaves the row under 32rem (a container query); below `wide` they are one "More actions" menu (`editor-menu.tsx`, opened by `MoreActionsTrigger`, as `PageHeader`'s is), since the buttons would split the row at 390 px and couldn't fit it at 320 (`test/e2e/layout.test.ts`).
- **A page's links never take its editor's room.** Subpages and "Linked from" sit under the editor in one area at most 30% of the screen tall, which scrolls past that (`editor.tsx`): dozens of them on a phone would otherwise squeeze the editor to nothing. Each leads with a line that says how many ("Subpages · 35", with "+ Subpage" and "Open in list →", the search `in:` it), then 8 of them (4 on a phone, two to a line) and "Show all 35", so that what links to the page is in sight however many are under it (`LinkedNotes`, `editor/linked-notes.tsx`).
- **A note names the page it is under**, leading its meta line (the table: under its title) in the list, grid, board and table, wherever they are shown, and opens it (`ParentPage`); the pages tree shows where a note sits already. Only that page, never the whole path, so the line stays one line on a phone; nothing for a note at the top, or under the note an embedded view is in. Its title is what a list read already holds, else read once per page (`useParentTitles`, once for the whole layout), never once per row, and kept current by the lists' poll. A shared note's page names none: a visitor isn't told where a note lives (`sharedListed` sends no place).
- **A pinned note is a row like any other**, with its preview and meta line, wherever the list is: pinned is where it is listed, not a smaller kind of note. A full set of pins (8) can push the latest notes below a phone's first screen.
- **Empty, loading and offline are states, not afterthoughts**: "No matches." / "No notes yet.", `Loading…` at the list's end, "offline" in the rail's footer with the edits waiting to sync.

### Limits

| What                | How many                                     | Where                                 |
| ------------------- | -------------------------------------------- | ------------------------------------- |
| Pinned notes        | 8 (the API refuses a 9th: `pinLimit`)        | `MAX_PINS`, `src/shared/pins.ts`      |
| A page of the list  | 50, then 50 more each time                   | `PAGE`, `hooks/search.hook.tsx`       |
| Tags shown as chips | 8 wide, 2 on a phone, plus selected ones     | `components/notes/tag-chips.tsx`      |
| Spaces in a track   | 4 wide, 2 on a phone, then a picker          | `components/notes/space-track.tsx`    |
| Saved views shown   | all, in the rail                             | `components/workspace/rail-views.tsx` |
| Views on Home       | a few: 8 wide, 4 on a phone, then "Show all" | `hooks/show-all.hook.ts`              |
| Spaces on Home      | the same                                     | `hooks/show-all.hook.ts`              |
| Links under a note  | the same                                     | `hooks/show-all.hook.ts`              |
| Pages under a page  | the 200 latest; the tree says so past that   | `MOST`, `hooks/pages.hook.ts`         |
| Those in the rail   | 10, then "View all"                          | `RAIL_CHILDREN`, `lib/rail-tree.ts`   |
| An embedded view    | its `limit` (10 by default)                  | `src/shared/embeds.ts`                |

## Checked, not just written

- `test/architecture.test.ts`: only `components/ui/` imports `@base-ui/react`, and only `components/shell/` (the design layer) imports `components/ui/`.
- `test/web/styles.test.ts`, on the compiled CSS and the components' class lists: the palette is Warm Notebook's, value for value, in light and dark (and the diff tints are `success` and `destructive` at 6–8%); the radius scale comes from `--radius`; no `rounded-[…]`, fixed `text-[…]`, `focus-visible:outline-*`, `aria-pressed:*` or `underline` outside the design system's own files; no library state selectors (`data-popup-open`, `data-[state=…]`, `aria-expanded:`, `data-vertical:`, `data-horizontal:`) outside the design layer; every `data-slot` in `src/web/` uses the `pad-` prefix; the focus utilities exist; scrollbars are thin and themed in both palettes (and in WebKit's pseudo-elements where `scrollbar-color` isn't read), and the scroll and aligned columns keep a gutter; every class of the app's own is in Tailwind's canonical form (`canonicalizeCandidates`, what its editor extension suggests), so a newer utility replaces an arbitrary value; the CSS is compiled by the Tailwind `package.json` pins; text in rem; fields at least 1rem; every size of Button, Toggle, Switch and the chips at least 24 px.
- `test/web/design-layer.test.tsx` and `test/e2e/design-layer.test.ts`: every role in `components/shell/` renders with `pad-*` slots and the app's prop and state-attribute vocabulary (`data-open`, `data-checked`, `data-pressed`, `data-disabled`, `data-highlighted`, `data-orientation`). The rail names itself and its navigation, marks the current place with `aria-current="page"`, and draws every count alike; a page has its header, `h1`, toolbar, labelled sections and one scroll column; Settings, at 320 and 1280 px, is that page: its title focused and in the tab's name, its sections labelled in uppercase, the title on the body's column.
- `test/web/utils.test.ts`: `cn` keeps every size `index.css` adds beside a text color.
- `test/e2e/scroll.test.ts`: the list scrolls in its page's body (beside the rail, its scrollbar drawn), edge to edge with the toolbar, which spans the canvas, a note open never scrolls the page, and Settings, Shared and Trash scroll in one place, their `Page`'s body (filling the canvas beside the rail), with the rail's navigation beside them on a wide screen; in a short window that navigation scrolls as one, its header and footer never. The test browser draws scrollbars (headless Chrome hides them), so their gutters are measured.
- `test/e2e/busy.test.ts`: 120 notes load by scrolling, the tag picker finds and stacks tags, every saved view is a place in the rail and the one in force its current one, and chips keep to two lines on a phone; and, in the busy workspace, Home, the notes in every layout, the rail (or its drawer) and History keep a phone's rules (`violations`) at 320, 390, 721 and 1280 px, under a header whose title keeps its width and whose controls never overlap or run off its side (`headerProblems`, in `test/e2e/support.ts`); and the rail, at 390 and 1280 px: its groups collapse from the keyboard and stay so after a reload, only Views and Pages scroll and no row shifts as they start to, a busy page shows ten notes and where the rest are with the open one among them, and a chain six pages deep keeps its guides and room for its titles, whole in their hints; and, at 320, 390, 721 and 1280 px, that deep note and its History keep their breadcrumbs on one line above a title with room and controls that don't overlap, the middle pages opening from their menu.
- `test/e2e/busy-places.test.ts`: in the same workspace, the Space picker finds a Space, keeps to it and gives every one back, by mouse and keyboard, at 320 and 1280 px; a hub's subpages and links lead with their counts, both in sight, at 320, 390, 721 and 1280 px; Home shows a few Spaces and views until asked for all; and a board of six columns, or one in rows by Space, keeps its headings and its sideways scrollbar on the screen.
- `test/e2e/workspace.test.ts`: the frame at 1280 px (the rail about 246 px beside the page, its views with their counts, pages, links, status and theme; collapsing it moves New into the header), a note on the whole canvas that the rail's search gives back to the list, the drawer at 320 and 390 px (☰, Escape, going somewhere closes it, New keeps the note's focus; its search and the page's, Ctrl+K reaching the one shown, Enter closing the drawer onto the results; New on the page), the toolbar's tracks and Save view, the header and toolbar that never move between the five layouts (each filling the full canvas under them at 1280 px and 2560 px), the table's framed sheet and the pages' framed rows, and grid cards one height in a row with their meta bottom-anchored.
- `test/e2e/consistency.test.ts`: the rail's Settings, Export and API draw the same (size, weight, color, underline, height); the editor's Pin keeps its name when pressed; the board's Columns picker has a chip's shape; a pinned row matches any other; every icon-only button in the list, a note and Settings shows a tooltip on hover.
- `test/e2e/theme.test.ts`: Dark and Light override the device and are remembered, System gives the choice back to the device, the browser's bar follows, and the rail's drawer holds the switcher at 320 and 390 px.
- `test/e2e/layout.test.ts` and `layouts.test.ts`: no sideways scroll, 24 px targets and 16 px fields at 320, 390 and 1280 px.
- `test/e2e/patterns.test.ts`: every menu (a note's, the editor's, a view's, a deep note's hidden pages), dialog and alert dialog (delete, share, token, the view dialogs), popover (tag picker, Space picker, Save this search, the board's Columns), History's tabs, the radio groups (theme, layout, filters), the share dialog's checkbox and the search's combobox hold their WAI-ARIA pattern: roles, names, states and keys, checked by `checkPattern` from `@ui-sdk/core/testing`, bundled with `Bun.build` and served from the app's origin (`test/e2e/a11y.ts`). Where the app departs from the checker on purpose (a view's Rename… moves focus into its dialog; the token dialog can't be dismissed), the test expects exactly that problem and says why.
- `test/e2e/focus.test.ts`: Pin and Unpin from a note's menu by keyboard leave focus on its Options in its new place; opened at Settings, Back to notes and a note opened from Shared land where they should; Enter then an arrow with no wait reaches the item on a note's menu (and on the board's Move to submenu, `layouts.test.ts`), and Escape right after a click on its trigger closes it.
- `test/e2e/contrast.test.ts`: on the list, a note (with History, and deep ones' breadcrumbs) and Settings, in light and dark, text at least 4.5:1, and control edges, state fills and edges, and the focus ring at least 3:1, measured on what the browser paints.
- `test/e2e/names.test.ts`: on the list, grid, table, board and pages, with a note's menu open, and on a deep note and its History, with the menu of their hidden pages open, in the Space picker and on a hub, no two controls in a row (or a region, outside a row) share an accessible name, read from Chrome's accessibility tree.
