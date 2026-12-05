---
name: architecture
description: How my-scratchpad is structured and the API-first rule. Use before adding an endpoint, a CLI command, an MCP tool or a PWA feature; when touching anything in src/server/ (routes, storage, migrations), src/shared/domain.ts or src/shared/errors.ts; when writing Effect code here; when changing lint config; or when test/architecture.test.ts fails.
---

# Architecture

The reasoning is in `docs/architecture.md`, and for Effect in `docs/effect.md`. Update them in the same change when a rule here moves.

## The rule

The HTTP API is the only way in. Each folder of `src/` is one responsibility: `shared/` (pure, used by everyone, imports no process), `server/` (the API; `server/storage/` is the only code that touches SQLite), `client/`, `config/`, `cli/`, `mcp/`, `web/`. Clients (`web/`, `cli.ts` + `cli/`, `mcp.ts` + `mcp-http.ts` + `mcp/`, `client/`, `integrations/`) never import `server/` at runtime (type-only imports are fine). `web/` imports no `bun`/`node:` modules, not `config/`/`client/`, and no Effect, not even through `shared/` (no runtime value from `shared/domain.ts`, `archive.ts` or `validation.ts`, which are Schemas; `test/web/bundle.test.ts` checks the built bundle). Storage imports nothing else of `server/`. The entry points (`src/server.ts`, `cli.ts`, `mcp.ts`, `mcp-http.ts`, `services.ts`) stay at the root: installed units and registrations name them. The MCP server over HTTP (claude.ai's connectors) is a client too, which reaches the API only over HTTP even where it shares the API's process (`src/services.ts`, what Railway runs, for memory): its OAuth lives in `mcp/oauth/` and answers OAuth's `{ error, error_description }`, not the API's shape (`docs/claude-ai.md`). `test/architecture.test.ts` enforces all of it.

## Imports

- Never `../`: `@/` is `src/`, `@integrations/` is `integrations/`, `@test/` is `test/`; `./` only for a sibling in the same folder.
- Effect by module path: `import * as Effect from "effect/Effect"`, `effect/http/HttpRouter`, `@effect/platform-bun/BunHttpServer`. Never a barrel (`effect`, `effect/http`, …): Bun loads all of it, ~30 ms per `pad` run.
- For Effect idioms, read `repos/effect/` (`LLMS.md`, `ai-docs/`), not the web.

## Adding a capability

1. A shape in `src/shared/domain.ts` (Schema; the type derives from it).
2. Storage in `src/server/storage/`: a method in the file of its area (`notes.ts`, `revisions.ts`, `views.ts`; `store.ts` composes them); a domain outcome is a `Schema.TaggedError` in `errors.ts`, SQL failures stay defects (`run` in `sql.ts`). Check-then-write goes in `sql.withTransaction`.
3. Route in `server/routes.ts` via `resource(path, { GET, POST, … })` (`resource.ts`): it adds the bearer check, `guard`'s error mapping and 405 + `Allow`; a secret in the path goes in `redactedParams` so the request log shows `REDACTED`. Reading a request and answering are helpers in `server/http.ts`. Refuse with `yield* refuse(code, status, detail?)`; map a new store error in `guard` (and the `Failure` type in `http.ts`).
4. Schema in `server/docs/openapi.ts`; mention in `docs/llms.ts` if agents should use it.
5. Test in `test/server/api.test.ts` (`testServer()` from `@test/support`: the real server on port 0; `server.run` reaches the Store and SQL).
6. Then clients: `client/client.ts` (a method on the `Client` service) → a command in `cli/commands/` (`effect/cli`) / a tool in `mcp/tools.ts` with its handler in `mcp/handlers.ts`, and `web/lib/api.ts`.

## PWA components

- Tailwind v4 utilities on the elements; no CSS classes of our own beyond the `@utility` tokens in `index.css` (`focus-ring`, `focus-ring-inset`, `focus-ring-cover`, `content-column`, `scroll-column`, `aligned-column`). The page never scrolls: what is taller scrolls in a `scroll-column`, its scrollbar at the column's edge, and a column lined up with it is an `aligned-column`. Write classes in Tailwind's canonical form (`styles.test.ts` checks), and use its newer utilities over arbitrary values: the PWA compiles with the pinned Tailwind through `scripts/tailwind.ts` (not `bun-plugin-tailwind`, which bundles an older one). Colors are the palette tokens (`bg-card`, `text-muted-foreground`, `border-border`, `text-primary`…, in `src/web/index.css`), never raw values; radii are `rounded-sm/md/lg/xl/full` (from `--radius`), text sizes Tailwind's plus `text-title`/`text-caption`/`text-label` (a new one is registered in `lib/utils.ts` too), dark mode follows the device's chosen theme (`lib/theme.ts`). Same role, same component: chips are `ChipToggle`/`ChipButton`/`ChipSelect`/`ChipRemove` (`components/shell/chip.tsx`), the app's links `QuietLink`/`QuietLinkButton` (`shell/quiet.tsx`), rows to pick from `Row`, cards that open something `ClickableCard` + `CoverButton`, section labels `SectionLabel`, a list's empty/cut-short line `ListMessage`, labelled fields `FormField`, show/hide buttons `DisclosureButton`, small badges `MetaBadge`; a toggle's pressed look is `ui/toggle.tsx`'s alone, and an icon-only button gets a `Hint` (with `keys` for its shortcut). See `docs/design-system.md`. Layout splits at `wide:`/`max-wide:`; hide-until-hover only behind `desktop-mouse:`. Text sizes in rem, fields never below 1rem, targets at least 24 px.
- Every control is shadcn's on Base UI (`src/web/components/ui/`: Button, Input, Textarea, Badge, Toggle, ToggleGroup, Tabs, Checkbox, Dialog, AlertDialog, Popover, Tooltip via `components/shell/hint.tsx`, DropdownMenu, Kbd, Sonner, and an Autocomplete written here on Base UI's, as shadcn has none: the search box's suggestions); adjust with `className`. A form field is `FormField` (Base UI's `Field`) around our `Input`. Add one with `bunx shadcn add <name>` (`--dry-run` first), point its `cn` import at `@/web/lib/utils`, and keep fields at 1rem. Icons from `lucide-react`.
- A layout (list, grid, table, board, pages) is one component in `components/notes/`, shown in every place (main list, embedded view, shared note) through `NoteLayout`; a place passes its `LayoutSettings` (editable or read-only links, sections, columns, where options are kept), never its own copy (`test/architecture.test.ts` checks). See "State in the PWA" in `docs/architecture.md`.
- Components by feature (`components/{notes,editor,views,settings,shell}/`); kebab-case files; hooks in `src/web/hooks/<name>.hook.ts`; plain logic, tested without React, in `src/web/lib/`.
- State: server reads through TanStack Query hooks (`lib/queries.ts` keys; components never import `web/lib/api.ts`, `test/architecture.test.ts` checks); note writes only through the outbox, which settles into the cache; pins/views are optimistic `useMutation`s; the open note is the `EditorSession` class (`useEditor`), whose `commit()` stays synchronous for `beforeunload`.
- A note body is markdown byte for byte (API contract): nothing rewrites it on save; Read-view ticks and Write-view helpers change only what the person acted on. The dialect lives in `src/shared/markdown.ts` (additive only); the renderer stays behind `components/editor/note-markdown.tsx`; a new body mode goes into `NoteEditor`. Pages are served under a CSP (`server/pages.ts`), a shared note's (`/s/:token`, `components/share/`) too: it shows the note alone, through the same renderer. See "Note bodies" in `docs/architecture.md`.
- A `src/web` file over 200 lines of code fails lint: split it; a component past ~8 props gets a hook or context instead.
- Browser behaviour (offline, tab close, stale answers, layout at 320/390/1280 px, keyboard) is tested in `test/e2e/` with `playwright-core` on the system Chrome (`CHROME=…`; skipped without one).

The details are in "State in the PWA" and "Styling the PWA" in `docs/architecture.md`.

## Errors

Codes live in `src/shared/errors.ts` (add new ones there); bodies are `{ error: code, message }`. Clients fail with `ApiError` (status, code, message) from `src/client/client.ts`; the PWA reads bodies with `readError()`.

## Deletes

Soft: a delete stamps `deleted_at`, and only `DELETE /api/trash/{notes,views}/:id` or 30 days removes the row (`storage/trash.ts`). Every storage read of notes or views filters `deleted_at IS NULL` (`ALIVE` in `storage/rows.ts`); new queries must too. See "The trash" in `docs/architecture.md`.

## Schema changes

Append a `{ id: "000N.name", statements }` to `MIGRATIONS` in `src/server/storage/migrations.ts`. Never edit, rename or reorder a shipped one. Don't use `IF NOT EXISTS` in new ones. Add a test in `test/server/migrations.test.ts` if it transforms data (`onFreshDb` + `migrateWith`).

## Check

```bash
bun test && bun run lint && bun run typecheck
```

Fix lint findings rather than disabling rules; if a rule must change, use a scoped override in `oxlint.config.ts` with a comment giving the reason.
