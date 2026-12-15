---
name: architecture
description: How my-scratchpad is structured and the API-first rule. Use before adding an endpoint, a CLI command, an MCP tool or a PWA feature; when touching anything in src/server/ (routes, storage, migrations), src/shared/domain.ts or src/shared/errors.ts; when writing Effect code here; when changing lint config; or when test/architecture.test.ts fails.
---

# Architecture

Read `docs/architecture.md` (layout, boundaries, adding a capability, errors, tooling) and `docs/effect.md`. The import boundaries, aliases and Effect-by-path are enforced by `test/architecture.test.ts`, which says why when one fails; the rest of the code's shape is in the code. What it can't tell you:

- **API first.** A capability lands in the route, `server/docs/openapi.ts` and a `test/server/api.test.ts` test, then in every client (`client/`, `pad`, MCP, PWA) through the same logic, which lives on the server or in `shared/`. A client that can't is a row in `docs/clients.md` saying why.
- **Errors** are `{ error: code, message }` with the code in `src/shared/errors.ts`; add one, never a bare string. A refused import or parent also sends `rule` and `params` (`shared/rules.ts` and its pt-BR sentence).
- **Deletes are soft** (`deleted_at`); every read of notes or views filters it.
- **Migrations** only append (`MIGRATIONS` in `storage/migrations.ts`), never edit a shipped one: load the `risky-change` skill.
- **Note bodies are markdown byte for byte**: nothing rewrites them on save; the dialect only grows.
- **PWA texts** go through `t` into both `i18n/en/web.ts` and `pt-BR/web.ts`; a screen's look and layout are the `design` skill's.
- **Effect idioms**: read `repos/effect/` (`LLMS.md`, `ai-docs/`), not the web.
- **Laws**: a promise that must hold for any input is a `law()` (`test/laws.ts`); copy `test/web/outbox-laws.test.ts`.
- **Lint**: fix findings rather than silencing them; an exception lives in the code with its reason (`oxlint-disable-next-line <rule> -- <reason>`).

```bash
bun run test && bun run lint
```
