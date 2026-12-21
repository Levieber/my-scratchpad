---
name: architecture
description: How my-scratchpad is structured and the API-first rule. Use before adding an endpoint, CLI command, MCP tool or PWA feature; when touching src/server/ (routes, storage, migrations), src/shared/domain.ts or src/shared/errors.ts; when writing Effect code; when changing lint config; or when test/architecture.test.ts fails.
---

# Architecture

Follow these rules (`test/architecture.test.ts` enforces boundaries; `docs/architecture.md` explains the decisions; `repos/effect/` holds Effect 4 docs).

## Boundaries & imports

- **API-first**: clients (`web/`, `cli/`, `mcp/`, `client/`, `integrations/`) never import `src/server/` or `bun:sqlite` at runtime.
- **`src/server/storage/`**: SQLite only; imports no HTTP, `shared/errors.ts`, or clients.
- **`src/shared/`**: pure (no `node:`/`bun`; only `shared/toml.ts` imports `smol-toml`).
- **`src/web/`**: no `node:`/`bun`, `config/`, `client/`, or Effect runtime values. Only `components/ui/` imports `@base-ui/react`; only `components/shell/` imports `components/ui/`.
- **Imports**: never `../` (use `@/`, `@integrations/`, `@test/`, `./`); never import Effect barrels (use `effect/Effect`, `effect/Schema`, etc.).

## Adding a capability (API-first)

1. **Domain**: add Schema in `src/shared/domain.ts`; keep shared logic in `src/shared/` or on the server.
2. **Storage**: add queries under `src/server/storage/` (wired in `store.ts`). Return `Schema.TaggedError` for domain failures; wrap check-then-write in `sql.withTransaction`; filter `deleted_at IS NULL` (`ALIVE`) and scope every query, cache/ETag, and backup to `owner_id`. Append migrations to `MIGRATIONS` (no `IF NOT EXISTS`, never edit shipped ones, keep defaults safe for all accounts, not just `owner` — load `risky-change`).
3. **Route**: add in `src/server/routes.ts` via `resource(path, scope, handlers)`. Use the narrowest `<resource>:<action>:<modifier>` scope (`SCOPES` in `src/shared/scopes.ts` + `docs/http.md`). Refuse with codes from `src/shared/errors.ts` and attach a `rule` from `src/shared/rules.ts` (translated in `src/shared/i18n/`) whenever `message` says more than the code — never rely on raw English `message` text in clients; map new storage errors in `resource.ts` and `http.ts`; list secret params in `redactedParams`.
4. **Docs & tests**: update `src/server/docs/openapi.ts` (and `llms.ts` if agent-facing), add API tests in `test/server/`.
5. **Clients**: wire `src/client/client.ts` → `cli/`, `mcp/`, and `web/`. Any intentional omission gets a row in `docs/clients.md` (`test/clients.test.ts`).
6. **Revert**: any new activity action needs an inverse in `src/server/storage/revert.ts`.

## Credentials & PWA basics

- Request narrowest scopes (`AGENT_SCOPES`, never `GRANTABLE_SCOPES`). Secrets live in `0600` files, never env vars in config, CLI args, URLs, logs, or browser storage. Treat `401` as re-auth and `403` as missing scope.
- PWA reads use TanStack Query (`web/lib/queries.ts`); note writes go through the outbox; errors/empty/loading go through the shared `Loading` / `FailedNotice` / `ErrorBoundary` paths; note bodies stay markdown byte-for-byte.
- PWA files: kebab-case, hooks `<name>.hook.ts`, ≤200 LOC outside `ui/`, ~≤8 props. Every user-visible string goes in both `src/shared/i18n/en/web.ts` and `pt-BR/web.ts` with explicit `locale`.
- Stateful or algebraic/parser modules get `law()` tests (`test/laws.ts`). Run `bun run test:unit && bun run lint`.
