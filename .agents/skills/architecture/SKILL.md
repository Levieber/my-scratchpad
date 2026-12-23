---
name: architecture
description: Repo structure and API-first rules. Use before adding an endpoint, CLI command, MCP tool, or PWA feature; editing src/server/, src/shared/domain.ts, src/shared/errors.ts, Effect code, or lint config; or when test/architecture.test.ts fails.
---

# Architecture

Enforced by `test/architecture.test.ts`; rationale in `docs/architecture.md`; Effect 4 docs in `repos/effect/`.

## Boundaries

- **API-first:** clients (`web/`, `cli/`, `mcp/`, `client/`, `integrations/`) never import `src/server/` or `bun:sqlite` at runtime.
- `src/server/storage/`: SQLite only; no HTTP, `shared/errors.ts`, or clients.
- `src/shared/`: pure (no `node:`/`bun`; only `shared/toml.ts` imports `smol-toml`).
- `src/web/`: no `node:`/`bun`, `config/`, `client/`, or Effect runtime values. Only `components/ui/` imports `@base-ui/react`; only `components/shell/` imports `components/ui/`.
- **Imports:** no `../` (use `@/`, `@integrations/`, `@test/`, `./`); no Effect barrels (use `effect/Effect`, `effect/Schema`, etc.).

## Adding a capability

1. **Domain:** Schema + shared logic in `src/shared/domain.ts` (or server).
2. **Storage:** queries under `src/server/storage/` (wired in `store.ts`); `Schema.TaggedError` for domain failures; `sql.withTransaction` for check-then-write; `deleted_at IS NULL` (`ALIVE`) and `owner_id` on every query/cache/ETag/backup. Append migrations to `MIGRATIONS` (no `IF NOT EXISTS`, never edit shipped, safe defaults for all accounts — load [risky-change](../risky-change/SKILL.md)).
3. **Route:** `resource(path, scope, handlers)` in its area's module (`src/server/note-routes.ts`, …; `src/server/routes.ts` assembles them) with narrowest `<resource>:<action>:<modifier>` (`SCOPES` in `src/shared/scopes.ts`, `docs/http.md`). Errors from `src/shared/errors.ts` + `rule` from `src/shared/rules.ts` (translated in `src/shared/i18n/`) when `message` adds detail; map storage errors in `resource.ts`/`http.ts`; list secret params in `redactedParams`.
4. **Docs & tests:** `src/server/docs/openapi.ts` (`objectOf` with the domain schema; search filters in `src/shared/search-filters.ts`; + `llms.ts` if agent-facing) and `test/server/` tests.
5. **Clients:** `src/client/client.ts` → `cli/`, `mcp/`, `web/`, and connected apps (`integrations/apps/`, e.g. Raycast, calling the API with `src/shared/` + `src/client/oauth.ts` per `docs/clients.md#apps`); deliberate omissions go in `docs/clients.md` (`test/clients.test.ts`).
6. **Revert:** new activity actions need an inverse in `src/server/storage/revert.ts`.

## Credentials & PWA

- Request narrowest scopes (`AGENT_SCOPES`, never `GRANTABLE_SCOPES`). Secrets live in `0600` files — never config env vars, CLI args, URLs, logs, or browser storage. `401` = re-auth; `403` = missing scope.
- PWA: TanStack Query (`web/lib/queries.ts`), outbox writes, shared `Loading`/`FailedNotice`/`ErrorBoundary`, byte-for-byte markdown bodies. Files kebab-case, hooks `<name>.hook.ts`, ≤200 LOC outside `ui/`, ~≤8 props. Strings in both `src/shared/i18n/en/web.ts` and `pt-BR/web.ts` with explicit `locale`.
- Stateful/algebraic/parser modules get `law()` tests (`test/laws.ts`). Verify: `bun run test:unit && bun run lint`.
