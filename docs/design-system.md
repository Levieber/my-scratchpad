# Design system: workspace and busy patterns

Workspace frame decisions and rules for busy scratchpads. Tokens, and what each is for, are in `src/shared/ui/styles/index.css`, and each limit is a named constant beside the list it cuts. The components are in [design-components.md](design-components.md), and how to build a screen in the `client-pwa` skill.

## Workspace frame

One frame for every signed-in screen: a collapsible **workspace rail** beside **one page** (phone: drawer behind `☰`).

```
wide (≥ 721 px)                                phone (320 px)
┌────────────┬───────────────────────────────┐ ┌──────────────────────┐
│ Scratchpad │ ☰  Title             ⋯   New  │ │ ☰  Title       ⋮ New │
│ [Search…]  │ [filter track] [tags] [layout]│ │ [filters, wrapped]   │
│ Home       │───────────────────────────────│ │──────────────────────│
│ VIEWS      │   the page's column           │ │ stacked sections     │
│ PAGES      │   (wide, list, or reading)    │ │ and rows             │
│ Agents/…   │                               │ │                      │
└────────────┴───────────────────────────────┘ └──────────────────────┘
```

- **Widths (`Page width`)**: `wide` (full canvas beside the rail — Home, notes in every layout, editor, History, Agents, Shared, Trash, Settings), `list` (840 px compact lists), `prose` / `reading` (760 / 960 px, a shared note's sheet).
- **One scroll column**: a workspace page never scrolls; header and toolbar align with the body's `scrollbar-gutter-stable` scroll area. Only the rail's middle groups (Views, Pages) scroll (except `short:` landscape phones, where the nav scrolls as one).
- **Shared note (`/s#<token>`)**: the exception, a page of its own with no rail. The window scrolls (`SharedFrame`, `min-h-dvh`), so the margins scroll it, a phone's bars fold away and it prints whole. The sheet stays centred between two equal margins: 760 px for prose, 960 px when the note shows a view, a table or a chart, its prose still stopping at `68ch`. A sticky bar holds the title once it is out of sight, and the visitor's actions, which fold into `⋮` below `wide`. With 3 or more `h2`/`h3`, the outline sits in the right margin from 1440 px, and behind the bar's **Contents** below that.
- **Consistent navigation**: `Home` is `/` (overview hub), All notes is `/notes`, open notes are `/notes/<id>` (keeping query params). Header `h1` sets the tab title and takes arrival focus. Below `wide`, secondary header actions fold into `⋮` (a lone Refresh stays an icon button).

## Busy-workspace decisions

Every screen is checked against one busy workspace (`scripts/busy-workspace.ts`: 10 Spaces, 12 views, 8 pins, deep trees, long tag tail, and 40 of what the other pages list), which speed is measured on too:

- **Bounded by default**: lists paginate 50 at a time (`ListEnd`); tag chips fill one measured line (rest in `FilterMultiSelect`, never unbounded property values); Space tracks become `FilterSelect` past 4 (2 phone); Home caps Spaces/views at 8 (4 phone) with `ShowAll`; rail tree caps children at 10 (sub-pages first + open note); subpages/backlinks cap at 8 (4 phone) inside `max-h-[30dvh]`.
- **Deep paths & headers**: breadcrumbs stay on one line above the title (first + `…` menu + last past 2 levels); action buttons stay beside the title on wide screens and fold into `⋮` below `wide`.
- **Boards & limits**: board columns scroll inside `pad-board` with sticky headings; over-limit groups warn in `destructive` (never block writes).
- **Loading, stale, failed, offline, crash**:
  - Never show empty messages or `0` counts before the first answer (`Loading` shape instead).
  - Kept notes during a new search/sort/Space dim (`Busy`, `aria-busy="true"`, 75% opacity ≥ 3:1 contrast) with `BusySeam` + `BusyBadge`; next-page loads and 5 s polls never dim.
  - Failed reads show one `FailedNotice` with Retry; offline shows `OfflineNotice`; what stays wrong shows in an `AlertCard`, and how an action went in a `Notice` beside it ([which to use](design-components.md#telling-something-went-wrong)); unknown routes show `NotFoundScreen` (zero API calls); render crashes show `CrashScreen` (Reload only, typed text kept).
  - Server actions show `Button pending` + `ActionStatus` ("Working…"); optimistic local-first edits don't spin; 15 s timeouts (2 min export/import) warn `TimedOut` instead of rolling back.
