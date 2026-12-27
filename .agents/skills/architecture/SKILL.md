---
name: architecture
description: Repo structure and API-first rules. Use before adding an endpoint, CLI command, MCP tool, or PWA feature; editing a server/ or storage/ folder, src/shared/domain/domain.ts, src/shared/domain/errors.ts, Effect code, or lint config; or when test/architecture.test.ts fails.
---

# Architecture

Enforced by `test/architecture.test.ts`; rationale in `docs/architecture.md`; Effect 4 docs in `repos/effect/`.

## Boundaries

- **API-first:** clients (`ui/`, `cli/`, `mcp/`, `client/`, `integrations/`) never import a `server/` or `storage/` folder or `bun:sqlite` at runtime.
- `src/modules/<subject>/server/`: its API routes; `src/modules/<subject>/storage/`: its queries, SQLite only; no HTTP, `shared/domain/errors.ts`, or clients.
- `src/modules/<subject>/domain/`: a subject's pure rules and types, for the server and every client (no `node:`/`bun`).
- `src/shared/`: as pure, for what no one subject owns. TOML is read only through `src/shared/domain/toml.ts`, and YAML and a markdown file's `---` fields through `src/shared/server/yaml.ts`, in scripts and tests too. It never imports a module, except the files in `NAMES_MODULES` (`test/architecture.test.ts`). No file sits loose in `shared/`, `app/` or `modules/`.
- `src/app/`: what joins the modules: the server and how a path becomes a route (`app/server/`), the store and the migrations (`app/storage/`), and the page itself, its addresses, Home, the rail and the API calls (`app/ui/`).
- A `ui/` folder (a module's, `app/`'s, `shared/`'s) is the PWA: no `node:`/`bun`, `config/`, `client/`, or Effect runtime values. It has `components/`, `hooks/` and `helpers/` (browser code outside React). `src/shared/ui/primitives/` wraps shadcn, and alone imports `@base-ui/react`; only the design layer, `src/shared/ui/components/`, imports it. `src/shared/ui/styles/` has the one stylesheet.
- **Imports:** no `../` (use `@/`, `@integrations/`, `@test/`, `./`); no Effect barrels (use `effect/Effect`, `effect/Schema`, etc.).

## Adding a capability

1. **Domain:** what the API takes and answers as schemas in `src/modules/<subject>/domain/schemas.ts` (example: `access`; a note's and a view's are in `src/shared/domain/domain.ts`), each field written once and types derived from them; an id passed on its own gets a branded type (`TokenId`). A decision is a plain function of values beside them, returning the rule it breaks (`tokenRefusal`); the route reads the clock and the store and passes them in.
2. **Storage:** queries in `src/modules/<subject>/storage/` (wired in `src/app/storage/store.ts`); `Schema.TaggedError` for domain failures; `sql.withTransaction` for check-then-write; `deleted_at IS NULL` (`ALIVE`) and `owner_id` on every query/cache/ETag/backup. Append migrations to `MIGRATIONS` (no `IF NOT EXISTS`, never edit shipped, safe defaults for all accounts — load [risky-change](../risky-change/SKILL.md)).
3. **Route:** declare each method with `operation()` in the subject's `server/operations.ts` (`src/modules/access/server/operations.ts`), then read its body with `asked(op)` and answer with `answered(op, value)` (`src/app/server/http.ts`). `resource(path, scope, handlers)` in its area's module (`src/modules/notes/server/note-routes.ts`, …; `src/app/server/routes.ts` assembles them) with narrowest `<resource>:<action>:<modifier>` (`SCOPES` in `src/modules/access/domain/scopes.ts`, `docs/http.md`). Errors from `src/shared/domain/errors.ts` + `rule` from `src/shared/domain/rules.ts` (translated in `src/shared/i18n/`) when `message` adds detail; map storage errors in `resource.ts`/`http.ts`; list secret params in `redactedParams`.
4. **Docs & tests:** `described()` writes the operation's part of `src/modules/docs/server/api/openapi.ts` (search filters in `src/modules/search/domain/search-filters.ts`; + `llms.ts` if agent-facing) and a test beside the route's place (`test/modules/<subject>/server/`).
5. **Clients:** `src/client/client.ts` → `cli/`, `mcp/`, `ui/`, and connected apps (`integrations/apps/`, e.g. Raycast, calling the API with `src/shared/`, `src/modules/*/domain/` and `src/client/oauth.ts` per `docs/clients.md#apps`); every feature has an entry in `contracts/clients.toml`, with `<client>.no = "<reason>"` for a client that leaves it out (`test/clients.test.ts`); a departure from an HTTP standard goes in `contracts/http-exceptions.toml` (`test/http.test.ts`).
6. **Revert:** new activity actions need an inverse in `src/modules/activity/storage/revert.ts`.

## Credentials & PWA

- Request narrowest scopes (`AGENT_SCOPES`, never `GRANTABLE_SCOPES`). Secrets live in `0600` files — never config env vars, CLI args, URLs, logs, or browser storage. `401` = re-auth; `403` = missing scope.
- PWA: TanStack Query (`app/ui/helpers/queries.ts`), outbox writes, shared `Loading`/`FailedNotice`/`ErrorBoundary`, byte-for-byte markdown bodies. Files kebab-case, hooks `<name>.hook.ts`, ≤210 LOC outside `primitives/`, ~≤8 props. Strings in both `src/shared/i18n/en/web.ts` and `pt-BR/web.ts` with explicit `locale`.
- Stateful/algebraic/parser modules get `law()` tests (`test/laws.ts`). Verify: `bun run test:unit && bun run lint`.
