---
name: architecture
description: How my-scratchpad is structured and the API-first rule. Use before adding an endpoint, a CLI command, an MCP tool or a PWA feature; when touching anything in src/server/ (routes, storage, migrations), src/shared/domain.ts or src/shared/errors.ts; when writing Effect code here; when styling the PWA; when changing lint config; or when test/architecture.test.ts fails.
---

# Architecture

The detail is in `docs/architecture.md`, `docs/effect.md` and `docs/design-system.md`. Update them in the same change when a rule here moves.

## The rule

The HTTP API is the only way in. `shared/` is pure (no process, no `node:`/`bun`); `shared/toml.ts` is the only file allowed to import `smol-toml`. `server/` is the API, and `server/storage/` the only code touching SQLite (it imports nothing else of `server/`). Clients (`web/`, `cli/`, `mcp/`, `client/`, `integrations/` and their entry points) never import `server/` at runtime; type-only imports are fine. The MCP server over HTTP stays a client even inside `src/services.ts`. `web/` imports no `bun`/`node:`, `config/`, `client/` or Effect (not even a runtime value from a Schema module of `shared/`). In `web/`, only `components/ui/` imports `@base-ui/react`, and only the design layer (`components/shell/`) imports `components/ui/`. `test/architecture.test.ts` enforces it all.

## Imports

- Never `../`: `@/` is `src/`, `@integrations/` is `integrations/`, `@test/` is `test/`; `./` only for a sibling.
- Effect by module path (`effect/Effect`, `effect/http/HttpRouter`), never a barrel: Bun loads all of it at runtime.
- For Effect idioms, read `repos/effect/` (`LLMS.md`, `ai-docs/`), not the web.

## Adding a capability

1. Shape in `src/shared/domain.ts` (Schema; the type derives from it).
2. Storage in the area's file under `src/server/storage/`; a domain outcome is a `Schema.TaggedError` in `errors.ts`; SQL failures stay defects. Check-then-write goes in `sql.withTransaction`.
3. Route in `server/routes.ts` via `resource(path, { GET, POST, … })` following `docs/http.md` (`test/http.test.ts` checks `/openapi.json` against it); refuse with `yield* refuse(code, status, detail?)`; map a new store error in `guard` (and `Failure` in `http.ts`); a secret path param goes in `redactedParams`.
4. Schema in `server/docs/openapi.ts`; `docs/llms.ts` if agents should use it.
5. Test in `test/server/api.test.ts` (`testServer()` from `@test/support`).
6. Clients: `client/client.ts` → a command in `cli/commands/`, a tool in `mcp/tools.ts` + `mcp/handlers.ts`, `web/lib/api.ts`. Every client gets it, through the same logic (on the server or in `shared/`, never once per client), or `docs/clients.md` says why not; `test/clients.test.ts` checks every endpoint in `openapi.json`.

## Errors, deletes, migrations

- Bodies are `{ error: code, message }`, codes in `src/shared/errors.ts` (add one there, never a bare string). A refused import or parent also sends `rule` and `params`: the sentence goes in `src/shared/rules.ts` and `src/shared/i18n/pt-BR/rules.ts`.
- Deletes are soft (`deleted_at`); every read of notes or views filters it (`ALIVE` in `storage/rows.ts`).
- Append `{ id: "000N.name", statements }` to `MIGRATIONS`; never edit a shipped one; no `IF NOT EXISTS`; a data transform gets a test in `test/server/migrations.test.ts`. Migrations and stored data are risky changes: load the `risky-change` skill.

## PWA

- **State**: server reads through TanStack Query hooks (components never import `web/lib/api.ts`); note writes only through the outbox; pins and views are optimistic `useMutation`s; the open note is `EditorSession`, whose `commit()` stays synchronous.
- **Layouts**: one component per layout in `components/notes/`, shown everywhere through `NoteLayout`; a place differs only by its `LayoutSettings`.
- **Note bodies are markdown byte for byte** (API contract): nothing rewrites them on save. The dialect is `src/shared/markdown.ts`, additive only; note components live in `src/shared/components.ts` (TOML behind `src/shared/toml.ts`, rendered by `components/notes/note-components.tsx`); the markdown renderer stays behind `components/editor/note-markdown.tsx`.
- **Look and frame** (`docs/design-system.md`): Warm Notebook. The palette in `index.css` is pinned value for value by `styles.test.ts`, so a change goes in the doc first. Content sits on soft-bordered `card` sheets (`border-border`; `border-input` is a control's edge). One `default` button per screen. Filters are segmented tracks (`Segmented`), and every count is the same quiet muted tabular figure. Diffs use 3 px `success`/`destructive` left bars, with `bg-diff-add`/`bg-diff-del` tints on raw lines only. The 1 + 3 Hybrid frame is `Workspace` > `WorkspaceRail` (`RailGroup`, whose `label` collapses it, with `open`/`onOpenChange` and a `count`; `RailItem` with `count` (its description, not its name)/`current` and, in a tree, `before`/`after`; `RailBranch` (a tree's level: half a rem and a guide line, to the fifth) and `RailMore` ("View all …", past a page's ten notes); `RailButton`, `RailToggle`; a header and footer that stay while everything between scrolls; a drawer below `wide`; `useWorkspace()` says if it is beside the page) beside one `Page` (`width` `reading` 960 / `list` 840 / `wide` full canvas; workspace pages — Home, notes, the note editor, History, Agents, Shared, Trash and Settings — are `wide`, stretching across large screens beside the rail, while standalone `/s/:token` uses the centred `reading` column) with a `PageHeader` (`h1` that is focused and in `document.title`; breadcrumbs on one line above the title's row at every width, here and in the note's header: past two pages `Trail` shows the first and last, a `…` `Menu` between them holding the rest; `actions` fold into a `⋮` menu below `wide`, except the `primary` one), an optional `PageToolbar`, and `PageSection`s. A new screen is a `Page`; the notes are `NotesPage`, and an open note takes the full canvas (no list beside it). Pick components by the "Choosing a component" table. Names are unique per row and region ("Open …", "Options for …", one verb per control), and a toggle keeps its name. Lay out at 320 px first.
- **Styling**: Tailwind utilities on elements, no CSS classes of our own beyond the `@utility` tokens in `index.css`; canonical class forms. Colors are palette tokens (`bg-card`, `text-muted-foreground`…), radii `rounded-sm/md/lg/xl/full`, text sizes Tailwind's plus `text-title/caption/label` (a new one also in `lib/utils.ts`). Layout splits at `wide:`/`max-wide:`; hover-only behind `desktop-mouse:`. Text in rem, fields ≥ 1rem, targets ≥ 24 px. The page never scrolls: a `scroll-column` does. Styles outside `components/shell/` read only the app's state attributes (`data-open`, `data-checked`, `data-pressed`, `data-disabled`, `data-highlighted`, `data-orientation`), never a library's own (`data-popup-open`, `data-[state=…]`, `aria-expanded:`, `data-vertical:`), and only the design layer styles ARIA states (`aria-pressed:`); every `data-slot` uses the `pad-` prefix (`test/web/styles.test.ts`).
- **Components**: contract-first — screens import only the design layer (`components/shell/`), never `components/ui/` or `@base-ui/react`, and never duplicate popover+search+list widgets in feature folders. `shell/` owns props, `pad-*` slots, and state attributes (`data-open`, `data-checked`, `data-pressed`, `data-disabled`, `data-highlighted`, `data-orientation`); wrap library primitives in `components/ui/` when they fit, or build custom implementations directly inside `components/shell/` when platform or library defaults fall short (`DateField` calendar, `Select`/`InputGroupSelect`/`FilterSelect`, `MultiSelect`/`FilterMultiSelect`, `CaretList`). Roles: `Button`, `IconButton` (button + `Hint`), `Menu` (items by `value` + `onAction(value)`), `ContextMenu` (desktop right-click sharing `Menu`'s contract), `ConfirmDialog`, `Dialog`, `Popover`, `Hint` + `TooltipProvider`, `SingleChoice`, `Segmented`, `MultiChoice`, `Select`/`InputGroupSelect`/`FilterSelect` (single select: compact or searchable field, input-group addon, toolbar chip), `MultiSelect`/`FilterMultiSelect` (searchable multi-select: field or toolbar chip), `DateField` (UTC custom calendar with keyboard grid navigation, month/year jump, `locale`/`weekStart`), `Toggle`, `Checkbox`, `Switch`, `FormField`, `Input`/`Textarea`, `InputGroup`, `Tabs`, `Combobox` (focus-gated suggestions closing immediately on blur), `CaretList` (structured, scrollable suggestions at a textarea's caret with empty state and footer action), `Badge`/`MetaBadge`, `Chip*`, `Quiet*`, `Row`, `ClickableCard` + `CoverButton`, `SectionLabel`, `ListMessage`, `DisclosureButton` (`label` = name + tooltip), `ShowAll` (a list kept to a few, with `useShowAll`), `MoreActionsTrigger` (a phone's ⋮), `RowMenuButton` (a row's menu, on hover with a mouse), `ThemeSwitcher`, `Toaster`, and the frame's `Workspace`/`WorkspaceRail`/`Rail*` and `Page`/`PageHeader`/`PageToolbar`/`PageSection`. Verify new or changed controls in `/_dev/components` (light/dark, 320–2560 px) before opening a PR. Props: `value`/`defaultValue`/`onValueChange`, `open`/`onOpenChange`, `disabled`, `invalid`, `destructive`, `render`. Icons from `lucide-react`.
- **Files**: by feature under `components/`, kebab-case; hooks `hooks/<name>.hook.ts`; plain logic in `lib/`, tested without React. Over 200 lines of code fails lint: split; past ~8 props, a hook or context.
- **Browser behaviour** (offline, tab close, late answers, layout at 320/390/1280 px and a width rule up to 2560 px, keyboard) is tested in `test/e2e/` on the system Chrome. A visual change is looked at from 320 px to 2560 px (`docs/design-system.md`, Screen sizes).
- **Accessibility** is checked there too (`test/e2e/a11y.ts`): a new menu, dialog, popover or choice gets a `checkPattern` check in `patterns.test.ts`; contrast (text 4.5:1; edges, states and the focus ring 3:1, so a control's edge is `border-input`) and unique names per row are measured on every screen. A single choice is `SingleChoice`; a popover gets an `aria-label`; a menu whose action redraws its trigger elsewhere gives `MenuTrigger` a `focusKey`, and focus follows it.

PWA texts: `t` (and `locale` for dates and numbers) from `web/lib/lang.ts`, each added to `shared/i18n/en/web.ts` and `pt-BR/web.ts` as a whole sentence; tags, operators and what a person wrote stay as they are. Tests refuse text written out in `src/web/` (`docs/architecture.md`, Languages).

## Laws

A promise that must hold for any input (the outbox's, a merge's, a parser's round trip) is a law: `law()` from `test/laws.ts` on fast-check, under `bun test` only. It states `statement`/`authority`/`limits`, generates `inputs`, and either asserts (`check`) or compares `run` with a `model` that imports nothing from the code; rare paths are `states` entered by `constructed` inputs. Copy `test/web/outbox-laws.test.ts`; a failure prints a replay line.

## Check

```bash
bun test && bun run lint
```

Fix lint findings rather than silencing them (`oxlint` checks rules and types via `tsrs`, with `correctness` + `suspicious`, `maxWarnings: 0`, and selected `pedantic`/`perf` rules, while TypeScript enforces `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitOverride`, `noFallthroughCasesInSwitch`, `noPropertyAccessFromIndexSignature`, and `noImplicitReturns`); an exception lives in the code (`oxlint-disable-next-line <rule> -- <reason>` above a line, `/* oxlint-disable <rule> -- <reason> */` atop a file that needs it throughout), and `oxlint.config.ts` is only for global and generic rules (the project, or a kind of file), with a comment giving the reason.
