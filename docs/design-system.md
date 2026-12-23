# Design system: workspace and busy patterns

Workspace frame decisions and rules for busy scratchpads. Tokens and limits live in [`.agents/skills/design/SKILL.md`](../.agents/skills/design/SKILL.md); component choices in [`.agents/skills/design-components/SKILL.md`](../.agents/skills/design-components/SKILL.md) and [design-components.md](design-components.md).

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

- **Widths (`Page width`)**: `wide` (full canvas beside the rail — Home, notes in every layout, editor, History, Agents, Shared, Trash, Settings), `list` (840 px compact lists), `reading` (960 px centred standalone `/s#<token>`).
- **One scroll column**: the page never scrolls; header and toolbar align with the body's `scrollbar-gutter-stable` scroll area. Only the rail's middle groups (Views, Pages) scroll (except `short:` landscape phones, where the nav scrolls as one).
- **Consistent navigation**: `Home` is `/` (overview hub), All notes is `/notes`, open notes are `/notes/<id>` (keeping query params). Header `h1` sets the tab title and takes arrival focus. Below `wide`, secondary header actions fold into `⋮` (a lone Refresh stays an icon button).

## Busy-workspace decisions

Every screen is checked against `test/e2e/busy-seed.ts` (10 Spaces, 12 views, 8 pins, deep trees, long tag tail):

- **Bounded by default**: lists paginate 50 at a time (`ListEnd`); tag chips fill one measured line (rest in `FilterMultiSelect`, never unbounded property values); Space tracks become `FilterSelect` past 4 (2 phone); Home caps Spaces/views at 8 (4 phone) with `ShowAll`; rail tree caps children at 10 (sub-pages first + open note); subpages/backlinks cap at 8 (4 phone) inside `max-h-[30dvh]`.
- **Deep paths & headers**: breadcrumbs stay on one line above the title (first + `…` menu + last past 2 levels); action buttons stay beside the title on wide screens and fold into `⋮` below `wide`.
- **Boards & limits**: board columns scroll inside `pad-board` with sticky headings; over-limit groups warn in `destructive` (never block writes).
- **Loading, stale, failed, offline, crash**:
  - Never show empty messages or `0` counts before the first answer (`Loading` shape instead).
  - Kept notes during a new search/sort/Space dim (`Busy`, `aria-busy="true"`, 75% opacity ≥ 3:1 contrast) with `BusySeam` + `BusyBadge`; next-page loads and 5 s polls never dim.
  - Failed reads show one `FailedNotice` with Retry; offline shows `OfflineNotice` (`WarningCard`); what a person wrote wrong (a block, a search, a schedule) shows in an `AlertCard`, and inside a figure's own card as its small line (`Failed`); unknown routes show `NotFoundScreen` (zero API calls); render crashes show `CrashScreen` (Reload only, typed text kept).
  - Server actions show `Button pending` + `ActionStatus` ("Working…"); optimistic local-first edits don't spin; 15 s timeouts (2 min export/import) warn `TimedOut` instead of rolling back.
