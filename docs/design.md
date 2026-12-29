# Design

Why the screens of the web app are laid out as they are, and what each part of them promises. Colors, sizes and what each is for are in `src/shared/ui/styles/index.css`. Every component runs at `/_dev/components` under `bun run dev`, and `bun run screenshots:busy` takes a picture of every page with a year of use in it.

## The frame

Every signed-in screen has one frame: a **rail** that can be folded, beside **one page**. On a phone the rail is a drawer behind `☰`.

```
wide (≥ 721 px)                                  phone (320 px)
┌────────────┬───────────────────────────────┐   ┌──────────────────────┐
│ Scratchpad │ ☰ Title                 ⋯ New │   │ ☰ Title       ⋮ New  │
│ [Search…]  │ [filter track] [tags] [layout]│   │ [filters, wrapped]   │
│ Home       │───────────────────────────────│   │──────────────────────│
│ VIEWS      │ the page's column             │   │ stacked sections     │
│ PAGES      │ (wide, list, or reading)      │   │ and rows             │
│ Agents/…   │                               │   │                      │
└────────────┴───────────────────────────────┘   └──────────────────────┘
```

- **A page has one of a few widths:** the whole space beside the rail for notes, boards and settings, a narrower column for compact lists, and a reading width for a shared note.
- **One thing scrolls.** The page's body does, and its header and toolbar line up with it. In the rail only the views and the pages scroll, except on a phone held sideways, where the whole rail does.
- **The title** of the page is its `h1`, names the browser's tab and takes the focus on arrival. On a phone, the other actions of the header fold into `⋮`.
- **An address is a place.** Home is `/`, all notes are `/notes`, and a note is `/notes/<id>`, which keeps the search it was opened from.

**A shared note is the exception:** a page of its own with no rail, for someone who may never have seen the app. The window scrolls, so the margins scroll it, a phone's bars fold away and it prints whole. The sheet stays centred, and is wider when the note shows a view, a table or a chart, while its prose keeps a readable line. A bar holds the title once it is out of sight, with the visitor's actions. A note with enough headings has an outline in the margin, or behind **Contents** where there is no room for one.

## A busy workspace

Every screen is judged with a year of notes in it, not with three.

- **Every list has a limit,** as a named constant beside it, and a way to the rest: the next page, **Show all**, or a filter in place of a row of chips. A phone's limits are lower.
- **A deep page** shows the first and the last of its path, on one line, with the others in a menu.
- **A board** scrolls inside itself and keeps its headings in sight. A group over its limit warns and never blocks a write.

## While loading, and when it fails

- **Never an empty message or a `0` before the first answer.** The shape of what is coming is shown instead.
- **A new search keeps the old notes,** dimmed but readable, until the answer comes. The next page of a list and a refresh in the background never dim anything.
- **An edit shows at once** and is sent afterwards, without a spinner. An action that waits for the server says so in its button. One that takes too long says that it may still finish, since undoing it could undo something that worked.
- **A read that failed** offers to try again. An unknown address calls no API. After a crash, the page offers only to reload, and what was typed is kept.

**Each kind of trouble has one component,** so that it looks the same everywhere. An error in red text of its own fails `test/shared/ui/styles.test.ts`.

| What went wrong                                    | Use                                                                                |
| -------------------------------------------------- | ---------------------------------------------------------------------------------- |
| A field's value                                    | `FormField`'s error, under it                                                      |
| Something stays wrong until someone acts           | `AlertCard`: `error` when it doesn't work until then, `warning` when it still does |
| The same, and it appears by itself                 | `WarningCard`, which a screen reader reads out                                     |
| The same, inside a block's card                    | `Failed` or `Refused` (`src/modules/blocks/ui/components/card-said.tsx`)           |
| How an action went, or why a control can't be used | `Notice`, one line beside it                                                       |
| How an action went, when its place is gone         | A toast (`done()`, `handle()`)                                                     |

## Components

**One role has one component,** in `src/shared/ui/components/`. A screen never imports `src/shared/ui/primitives/` or `@base-ui/react`, so that another library can take its place without a screen changing.

**Take the library's behavior when it is accessible already,** such as a menu, a dialog or tabs, and wrap it in `primitives/`. Build our own when the platform falls short:

- **`DateField`:** the browsers' own date input differs between them. Its value is a day, with no time zone, and it asks for the zone whose today it opens on: `timeZone()`, the one in Settings.
- **The select family:** a field, an addon of an input and a chip in a toolbar each promise something different, over one list of choices.
- **`CaretList`:** completions sit at the cursor of a text without taking the focus from it.

Some behavior looks like a mistake and isn't:

- **Menus, dialogs, popovers and tooltips open with an animation and close at once,** so that one fading away never takes a click.
- **Keys pressed while a menu opens** wait for the focus to be in it.
- **A row that an action moves** gets the focus back where it lands.
- **A list of choices inside a drawer** is drawn inside it too, or a screen reader loses the controls beside it.
- **The workbench** (`/_dev/components` and `/_dev/prototypes`) is never in what production serves.
