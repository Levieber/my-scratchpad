# Architecture

Decisions and invariants that are not obvious from reading the code. Everything outside the PWA uses Effect 4 ([effect.md](effect.md)).

## Core decisions

- **API-first.** The HTTP API is the only way in. Every client (PWA, `pad`, MCP, `curl`) calls the same endpoints so none gets a capability the others lack. Import boundaries are enforced by `test/architecture.test.ts`.
- **Error contract.** Every non-2xx body is `{ "error": "<code>", "message": "<english>" }`, with codes from `src/shared/errors.ts`. What `message` says beyond the code is a rule of `src/shared/rules.ts`, sent as `rule` and `params` so a client can say it in another language (for a formula, `within` holds the names that lead to the fault); `refuse` and `errorJson` (`src/server/http.ts`) take nothing else. A rule a person using the app can break goes in `USER_RULES`, which doesn't compile without every translation; the rest have English alone. Storage fails with tagged domain errors mapped in `src/server/resource.ts`; SQL failures are defects (`500 internal`).
- **One home per failure in the PWA.** Rendering crashes → `ErrorBoundary` (`CrashScreen`, Reload only, typed text kept); uncaught errors/rejections → `lib/uncaught.ts`; failed reads → `FailedNotice`; action errors → a toast (`handle`) or the screen that asked (`refusal`, both in `lib/failures.ts`); unknown paths → `NotFoundScreen` (server returns 404 HTML, zero API calls). `Unauthorized` and `Offline` are never crashes.
- **Errors a person can read.** Each error is whole in one language. The app's controls shouldn't let a mistake through, so one that needs a technical explanation is a control to fix, not a text to translate. The PWA words an API error from its `rule` when it is in `USER_RULES` (`src/shared/rules.ts`), else from its `code`. What someone writes by hand (a block's TOML, a formula, an edited export) is the advanced way, whose errors are in English with every detail (`src/shared/authoring-errors.ts`). A refusal without a code comes from a proxy, so it is worded from the status alone, and a browser's exception is never quoted (`explain`, `lib/api-error.ts`; `test/architecture.test.ts` finds a quoted one).
- **One log for client errors.** Every failure goes through `logError` (`lib/error-log.ts`), marked as shown to the person or in the background. It alone writes to the console (lint refuses `console` elsewhere in `src/web/`), and to whoever subscribed with `onErrorEvent`, which is where an exporter plugs in. An event holds only codes, statuses, type names and stack frames: messages can quote notes, so they are left out. Being offline or signed out is a state, not an error, and isn't logged.
- **Languages (`en`, `pt-BR`).** Server, `pad`, and MCP speak English; the PWA resolves one language at load (`web/lib/lang.ts`), using whole-sentence entries in `shared/i18n/` and explicit `locale` for dates/numbers (checked by `i18n`, `hardcoded-text`, and `unused-text` tests).
- **Note bodies are markdown byte-for-byte.** Nothing rewrites markdown on save; syntax extensions (`shared/markdown.ts`, `shared/components.ts`) are additive and degrade to plain text/code blocks when unknown. Raw HTML is escaped, `javascript:` links are dropped, and images render as links (never fetched).
- **UI library isolation.** Feature screens import only `src/web/components/shell/`; only `components/ui/` imports `@base-ui/react`. Library state quirks stay inside `ui/`/`shell/` behind `pad-*` slots and our state attributes so swapping the primitive library leaves screens untouched.
- **PWA state choices.** TanStack Query is used because it drops stale out-of-order answers; note writes go only through the offline outbox (`lib/outbox.ts`) and merge three-way on `412`; the open note uses synchronous `EditorSession.commit()` so `beforeunload` never drops typing. Smaller built-in helpers beat adding Router, Form, Virtual, Hotkeys, or Store libraries.

## Security & access

What each part must hold, how to attack it, and its test: [`.agents/skills/security/SKILL.md`](../.agents/skills/security/SKILL.md).

- **Share links** rely solely on a 256-bit token, so a link is the whole credential.
- **Sessions.** The browser's cookie is `HttpOnly` and stored as a SHA-256 hash. A non-secret `pad_signed_in` marker lets `session-gate.ts` show the sign-in screen before making any request.
- **Observability.** Every response carries `x-request-id` and logs one JSON line in production. `GET /api/health` is public, runs `Store.ping`, and returns `200` with commit SHA or `503 unavailable`.

## Storage and migrations

- SQLite + FTS5 behind `Store` (`src/server/storage/`), with `PRAGMA foreign_keys = ON`.
- Migrations in `src/server/storage/migrations.ts` are **append-only**, applied in one transaction at startup (never edit, rename, or reorder shipped migrations; only `0001`/`0002` use `IF NOT EXISTS`).
- **Soft deletes and account isolation.** Every read of notes/views filters `deleted_at IS NULL` (`ALIVE`), and every query, cache/ETag, export, import, and backup is scoped to `owner_id` — no endpoint (including admin tokens) reads or writes another account's notes or archives. Only purge or the 30-day hourly sweep removes rows.
- **History & revert.** Content edits write `note_revisions` in the same transaction (folding edits from the same author/origin within 5 min). `revert.ts` undoes entries via normal writes only while current state still matches; any new activity action needs an inverse there.
- **Optimistic concurrency.** `updated_at` is the `ETag` (`If-Match` → `412 noteChanged`); `POST` accepts client-chosen `id` (`409 noteExists`) for safe retries. Check-then-write runs in `sql.withTransaction`.

## Tooling

- `bun run lint` runs `bun lint` (with Bun's built-in type check — no separate `tsc`, `oxlint`, or `tsrs`), `bun fmt`, and `knip` (`bun run lint:fix` fixes sequentially). Prefer fixing findings over inline disables (`// oxlint-disable-next-line <rule> -- <reason>`). If a finding looks wrong or differs after a Bun upgrade, revalidate against upstream tools (`bunx --package typescript@<ver> tsc --noEmit`, `bunx tsrs --noEmit`, `bunx oxlint`, or `bunx oxfmt`).
- `bun run lint:iac` checks `.infra/`, `Dockerfile`, and `scripts/*.sh`; `bun run lint:actions` checks `.github/workflows/` (`mise.toml` pins those tools).
- Tests use `test/support.ts` (`testServer`, `testStore`, `spawnEnv`). Stateful modules and pure parsers/merges get `law()` property tests (`test/laws.ts`, example: `test/web/outbox-laws.test.ts`, `test/server/access-laws.test.ts`). State rules follow three named kinds inside `law()` — invariants (hold in every state), transitions (hold on every `before → command → after` step), and reachable branches (`states` + `constructed` + `reach()`, measurable with `PROPERTY_STATS=1` via `fast-check`'s `logStatistics`) — plus explicit rejection-path tests (`given` / `when` / `rejected`). We deliberately keep these checks on `fast-check` driving real code rather than adopting `@alchemy.run/domain`: separate model proofs duplicate server logic (violating API-first), `oxc-parser` versions conflict with `knip` under the single-copy lockfile guard, `z3-solver` adds heavy dependencies, and SMT path explosion slows multi-field checks. `repos/` holds vendored reference source and is ignored by tests and linters.
