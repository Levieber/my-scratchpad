---
name: architecture
description: How my-scratchpad is structured and the API-first rule. Use before adding an endpoint, CLI command, MCP tool or PWA feature; when touching src/server/ (routes, storage, migrations), src/shared/domain.ts or src/shared/errors.ts; when writing Effect code; when changing lint config; or when test/architecture.test.ts fails.
---

# Architecture

Follow these rules and checklists for every code change. Deep reference: `docs/architecture.md` and `docs/effect.md`. For Effect 4 idioms, read `repos/effect/` (`LLMS.md`, `ai-docs/`), **not** web search. For UI tokens/components/audits, load `design`, `design-components`, and `design-audit`.

## Boundaries (enforced by `test/architecture.test.ts`)

- **HTTP API is the only way in.** Clients (`src/web/**`, `cli/`, `mcp/`, `client/`, `integrations/**`, and their entry points) never import `src/server/` or `bun:sqlite` at runtime (`pad serve` is the lone launcher exception; type-only imports are allowed). The HTTP MCP server stays a client even inside `src/services.ts`.
- **`src/server/storage/**`** touches SQLite alone and imports nothing else in `server/`, `shared/errors.ts`, `effect/http`, or any client.
- **`src/shared/**`** is pure: no process folder and no `node:`/`bun` imports. Only `src/shared/toml.ts` may import `smol-toml`.
- **`src/web/**`** imports no `node:`/`bun`, `config/`, `client/`, or Effect (not even runtime values from `shared/` Schema modules; checked by `test/web/bundle.test.ts`).
- **PWA layers**: `web/components/**` never imports `web/lib/api.ts` (use hooks in `web/hooks/`). Only `components/ui/` imports `@base-ui/react`; only `components/shell/` imports `components/ui/`. Layout components (`note-list`, `note-board`, `note-table`, `page-tree`) are imported only by `components/notes/note-layout.tsx`.

## Imports

- **Never use `../`** (tests included): use `@/` (`src/`), `@integrations/` (`integrations/`), `@test/` (`test/`), and `./` only for siblings in the same folder.
- **Never import Effect barrels** (`effect`, `effect/http`, `@effect/platform-bun`): import by module path (`effect/Effect`, `effect/Schema`, `effect/http/HttpRouter`).

## Checklist: adding a capability (API-first)

1. **Domain shape**: add Schema in `src/shared/domain.ts` (derive TS types from it). Put shared logic in `src/shared/` or on the server — never duplicate across clients.
2. **Storage**: add queries in the area's file under `src/server/storage/` (composed in `store.ts`).
   - Return domain failures as `Schema.TaggedError` in `src/server/storage/errors.ts`; let SQL errors stay defects.
   - Wrap check-then-write in `sql.withTransaction`.
   - Soft deletes only (`deleted_at`); every read of notes/views must filter `deleted_at IS NULL` (`ALIVE` in `storage/rows.ts`).
   - Any schema change appends `{ id: "000N.name", statements }` to `MIGRATIONS` in `src/server/storage/migrations.ts` (no `IF NOT EXISTS`, never edit shipped migrations; test data transforms in `test/server/migrations.test.ts`; **load `risky-change`**).
3. **Route**: add in `src/server/routes.ts` via `resource(path, access, { GET, POST, … })` following `docs/http.md`.
   - **Scope**: `access` is the narrowest `<resource>:<action>:<modifier>` scope that fits the route (one per method as `{ GET: "notes:read:self", POST: … }` when they differ), with a `:public` modifier (held by the anonymous principal, as `health:read:public`) for the rare route anyone may call. To add a scope, append it to `SCOPES` in `src/shared/scopes.ts` and to the table in `docs/http.md#scopes`; exact matching means `:all` never grants `:self`. A route with no scope fails `test/server/scopes.test.ts`.
   - Refuse with `yield* refuse(code, status, detail?)` using a code from `src/shared/errors.ts` (add one there — never invent a bare string).
   - Map new storage errors in `guard` (`src/server/resource.ts`) and `Failure` (`src/server/http.ts`).
   - Put secret path params in `redactedParams`.
4. **Docs & API tests**: update `src/server/docs/openapi.ts` (checked by `test/http.test.ts` and `test/clients.test.ts`), update `src/server/docs/llms.ts` if agents should know, and write API tests in `test/server/` using `testServer()` from `@test/support`.
5. **Every client**: wire `src/client/client.ts` → `src/cli/commands/` (`pad`), `src/mcp/tools.ts` + `src/mcp/handlers.ts` (MCP), and `src/web/lib/api.ts` + hooks (PWA). Any intentional client omission **must** be documented as a row in `docs/clients.md` (`test/clients.test.ts` checks parity).
6. **Activity revert**: if a new activity action is added, add its inverse in `src/server/storage/revert.ts`.

## Checklist: a client's credentials

Details: [docs/tokens.md](../../../docs/tokens.md).

- Ask for the narrowest scopes that do the job (`AGENT_SCOPES` for a coding agent), never `GRANTABLE_SCOPES` by habit.
- A secret lives in a `0600` file (`writeClientFile`), never in an environment variable a config sets, a command line, a note, a URL, a log, an agent's config or page storage. A config names a file (`--agent <name>`, `--token-file`), not a token.
- Treat `401` as "sign in again" and `403` as "this credential lacks the scope": never retry a `403` with broader credentials on its own.
- Keep the one-refresh-at-a-time lock (`renewSignIn`) for any file that holds a refresh token.

## PWA & i18n rules

- **State**: server reads via TanStack Query hooks (`web/lib/queries.ts`); note writes only through the outbox (`web/lib/outbox.ts`, `sync.ts`); a hook returns `undefined`/not `answered` until data exists and never turns a failed read into an empty list: the cache's `onError` records it (`web/lib/failed-reads.ts`), so `Loading` shows the failed notice (the session gate's `Unauthorized` and `Offline` are not failures); pins/views via optimistic `useMutation`; open note via synchronous `EditorSession.commit()`.
- **Note bodies are markdown byte-for-byte** (API contract): never rewrite markdown on save. Extend dialect additively in `src/shared/markdown.ts` and component registry in `src/shared/components.ts`.
- **File size & props**: kebab-case files, hooks as `<name>.hook.ts`, plain logic in `web/lib/`. In `src/web/` (except `ui/`), >200 LOC fails lint (split it); past ~8 props, use a hook or context.
- **Languages (`en` and `pt-BR`)**: every user-visible PWA string goes through `t` (`web/lib/lang.ts`) in both `src/shared/i18n/en/web.ts` and `pt-BR/web.ts` as whole sentences; format dates/numbers with `locale` from `lib/lang.ts` (never `undefined`). Checked by `test/shared/i18n.test.ts`, `test/web/hardcoded-text.test.ts`, and `test/web/unused-text.test.ts`. Refused import/parent rules go in `src/shared/rules.ts` and `pt-BR/rules.ts`.

## Where the PWA catches errors

One place per kind (details in `docs/architecture.md`): rendering errors in `ErrorBoundary` (Reload, typed text kept), uncaught errors and rejections once in `web/lib/uncaught.ts`, failed reads in the one `FailedNotice`, errors the app catches itself in `handle` (`web/lib/failures.ts`), an address that is no page in `NotFoundScreen` (`isAppAddress`, no server asks), a missing note in `MissingNoteNotice`. `Unauthorized` and `Offline` are never reported as crashes. Don't add a `try/catch` that shows its own text, or a bare `console.error`, for these.

## Property tests (laws) & lint

- Stateful modules (outbox) or pure algebra/parsers/merges get `law()` tests (`test/laws.ts` on `fast-check`, copy `test/web/outbox-laws.test.ts`). Fix bugs there law-first.
- Run `bun run test:unit && bun run lint` (`oxlint` with types via `tsrs`, `oxfmt`, `knip`; `bun run lint:fix` fixes sequentially).
- Fix lint findings instead of silencing them. Inline exceptions need a reason (`oxlint-disable-next-line <rule> -- <reason>`); `oxlint.config.ts` is only for global/generic rules with comments explaining why.
