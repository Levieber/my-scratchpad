# HTTP standards

The HTTP API follows RFC standards so generic clients, caches, proxies, and agents behave predictably. Deliberate departures live in [Exceptions](#exceptions). `test/http.test.ts` checks `/openapi.json` against this contract.

## Method semantics (RFC 9110 §9)

- **Safe reads:** `GET` never mutates state.
- **Idempotent writes:** `PUT`/`DELETE /api/pins/{id}` and `DELETE /api/notes/{id}/share` are idempotent; repeating `DELETE` on a note/view/trash entry returns `404` once gone (RFC 9110 §9.2.2 governs state, not status).
- **Creation:** `POST` on collections/sub-resources (`/api/notes`, `/api/views`, `/api/views/{id}/copy`, `/api/notes/{id}/share`).
- **Partial update:** `PATCH` (RFC 5789) updates sent fields on `/api/notes/{id}` and `/api/views/{id}`; no-op note writes (`PATCH`/`replace`/`append`) leave `updated_at`, `ETag`, and history unchanged.
- **Unsupported method:** returns `405` with `Allow` (RFC 9110 §15.5.6).

## Status codes (RFC 9110 §15)

| Status | Meaning                                                                                                       | Ref                              |
| ------ | ------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| `200`  | Read, update, restore, existing share link, import result                                                     | RFC 9110 §15.3.1                 |
| `201`  | Created; always carries `Location`                                                                            | RFC 9110 §10.2.2, §15.3.2        |
| `204`  | Delete, unshare, pin/unpin; empty body                                                                        | RFC 9110 §15.3.5                 |
| `304`  | Matching `If-None-Match`; carries `ETag`, empty body                                                          | RFC 9110 §15.4.5                 |
| `400`  | Bad JSON, invalid body/query/parent/layout/options, or invalid `kind` (`note` or `reference`)                 | RFC 9110 §15.5.1                 |
| `401`  | Missing/invalid credential (checked before preconditions so unauthenticated callers never see `304`/`412`)    | RFC 9110 §15.5.2                 |
| `403`  | Failed CSRF check on cookie write, or missing scope (`forbidden`, message names scope)                        | RFC 9110 §15.5.4                 |
| `404`  | Unknown path or missing/trashed resource                                                                      | RFC 9110 §15.5.5                 |
| `405`  | Unsupported method; carries `Allow`                                                                           | RFC 9110 §15.5.6                 |
| `409`  | Duplicate id/view name, pin limit, or failed `replace` match                                                  | RFC 9110 §15.5.10                |
| `412`  | Stale `If-Match` (`noteChanged`)                                                                              | RFC 9110 §15.5.13                |
| `413`  | Body too large (`payloadTooLarge`: 2 MiB default, 16 KiB auth/token routes, `PAD_MAX_IMPORT_BYTES` on import) | RFC 9110 §15.5.14                |
| `415`  | Unknown `Content-Type` (`unsupportedMediaType`, lists accepted types; `PATCH` sends `Accept-Patch`)           | RFC 9110 §15.5.16, RFC 5789 §3.1 |
| `422`  | Valid archive from a newer export format (`unsupportedFormat`)                                                | RFC 9110 §15.5.21                |
| `5xx`  | `500` `internal`, `502` `backupsUnavailable`, `503` `backupsDisabled` / `unavailable`                         | RFC 9110 §15.6                   |

## Authentication

All routes except `/api/health`, public shares, invites, first-run setup, and sign-in require one of:

- **Personal access token (`Authorization: Bearer padpat_…`):** scripts/webhooks/headless (`pad token create` or **Account & access › Access tokens**); scoped (capped by role), optional bound `(author, client, caller)` and expiry.
- **OAuth access token (`Authorization: Bearer padat_…`):** OAuth-approved app/agent; scoped (capped by role), bound author, 1 h lifetime with rotating refresh token.
- **Session cookie (`pad_session`):** PWA (`POST /api/session` → `204`, host-only `HttpOnly`, `SameSite=Strict`, `Path=/`, `Secure` off loopback). Idle expiry 30 days (`GET /api/session`), cleared on `DELETE /api/session` or **Account & access › Devices** (`DELETE /api/sessions/{id}`). Paired with non-`HttpOnly` hash `pad_signed_in` so the PWA detects auth state and stale `401`s without probing.

`Authorization` is authoritative when present. Cookie writes (and browser-originated public auth writes) pass `checkCsrf` (`src/server/session.ts` via `src/server/resource.ts`): if `Sec-Fetch-Site` is present, only `same-origin`/`none` pass; else `Origin` must match `PAD_PUBLIC_URL` or `Host` exactly. Safe methods, bearer requests, and OAuth client endpoints skip CSRF. Body limits default to `2 MiB` (`DEFAULT_MAX_BODY_BYTES`, `src/server/http.ts`; `16 KiB` auth/token; `PAD_MAX_IMPORT_BYTES`, default `64 MiB`, import). Cookies/tokens are stored SHA-256 hashed and omitted from exports.

### Who and where from

Notes, revisions, and activity record `author`, `client` (`pwa`, `pad`, `mcp`, or app name), `caller` (program driving the client, e.g. `claude-code`; `null` for person), and optional `model` (`claude-opus-5-5`). Server writes (recurring notes) record none. No backfill.

| Credential            | `author`                | `client`                                                   | `caller`                |
| --------------------- | ----------------------- | ---------------------------------------------------------- | ----------------------- |
| Session cookie        | `human`                 | `pwa`                                                      | `null`                  |
| OAuth access token    | approved author         | grant's single client, or `X-Pad-Client` if several/`null` | grant's caller          |
| Personal access token | bound or `X-Pad-Author` | bound or `X-Pad-Client` (`null` without)                   | bound or `X-Pad-Caller` |

Headers normalize like author names (lowercase, non-alnum → `-`, max 40). **`model`** comes from `X-Pad-Model` on bearer requests (ignored on cookies; lowercase with `.`, `/`, `:`, max 80; never vouched for by sign-in). Filter via `client=`, `caller=`, `model=` (or `client:mcp`, `-client:mcp`). Revisions/sessions fold only when all four match. `author:claude` also matches `claude-code` and `claude-ai` (`authorNames`, `src/shared/author.ts`).

## Signing apps in with OAuth

| Endpoint                                            | Purpose                                                                                                |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `GET /.well-known/oauth-authorization-server`       | RFC 8414 metadata (`S256` PKCE only, `iss`)                                                            |
| `POST /oauth/register`                              | RFC 7591 dynamic registration (`client_name`, `redirect_uris`, `token_endpoint_auth_method`)           |
| `GET /oauth/authorize`                              | PWA consent screen (redirects to sign-in if needed)                                                    |
| `POST /oauth/token`                                 | `authorization_code` + PKCE verifier, `refresh_token`; returns `{ error, error_description }`          |
| `POST /oauth/revoke`                                | RFC 7009: revokes grant                                                                                |
| `GET`, `POST /api/oauth/authorization`              | Consent screen read/submit (`oauth:approve:self`); returns `redirect_to`                               |
| `GET /api/oauth/grant`                              | Remote MCP token check (OAuth access tokens only; `id`, `name`, `scopes`, attribution, or `401`)       |
| `GET /api/oauth/grants`, `DELETE …/{id}`            | Connected apps & revocation (`grants:manage:self`)                                                     |
| `GET`, `POST /api/oauth/redirects`, `DELETE …/{id}` | `env` (`PAD_OAUTH_REDIRECTS`) and `user` (`user_oauth_redirects`) redirect URIs (`grants:manage:self`) |

Rules:

- **PKCE `S256` mandatory** for all clients; codes last 5 min, single use.
- **Exact redirects:** registration blocks fragments, non-loopback `http:`, and browser-only schemes. Consent/token allow only loopback `http://`, `PAD_OAUTH_REDIRECTS` (defaults to Claude's callbacks when unset), or account-trusted `user_oauth_redirects` (removing one invalidates pending codes immediately).
- **Bounded scopes:** unset `scope` requests note read/write. `sessions:manage:self`, `grants:manage:self`, `oauth:approve:self`, and `:public` are never grantable. Invalid requests display errors on the consent screen without redirecting.
- **Author & attribution (`attributionOf`, `src/shared/oauth.ts`):** user confirms author at consent. RFC 8707 `resource` `<origin>/mcp` records `client: mcp` and `caller` = host (`claude.ai` → `claude-ai`) or local app name. Loopback clients may pass `pad_author`, `pad_caller`, and `pad_clients` (`mcp pad` only). Non-loopback apps may only pre-select `pad_author=human`, and none may impersonate `pwa`/`mcp`/`pad`.
- **Registration & storage:** max 500 clients (unapproved evicted after 1 day or LRU past cap); no CORS. Codes, tokens, and secrets stored SHA-256 hashed; refresh tokens rotate and reuse revokes the grant.

## Scopes

Format: `<resource>:<action>:<modifier>` (`src/shared/scopes.ts`; route declares per method via `resource()` in `src/server/routes.ts`; emitted as `x-pad-scope` in `/openapi.json`). `:self` = own data, `:all` = instance-wide (no owner leak; `backups:write:all` returns aggregate totals only), `:public` = anonymous.

| Scope                                                                | Routes                                                                                                                                        |
| -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `notes:read:self`                                                    | read notes, search, count, totals, tags, properties, templates, recurring, pins, spaces, links, revisions, diff, property history, components |
| `notes:write:self`                                                   | create, edit, append, replace, rename links, pin                                                                                              |
| `notes:delete:self`                                                  | `DELETE /api/notes/{id}` (to trash)                                                                                                           |
| `trash:read:self`, `trash:restore:self`, `trash:purge:self`          | trash list, restore note/view, purge                                                                                                          |
| `views:read:self`, `views:write:self`                                | saved views                                                                                                                                   |
| `shares:read:self`, `shares:write:self`                              | share links                                                                                                                                   |
| `activity:read:self`, `activity:review:self`, `activity:revert:self` | activity log, review, revert                                                                                                                  |
| `recurring:run:self`                                                 | run/skip recurring notes                                                                                                                      |
| `export:read:self`, `import:write:self`                              | JSON archive                                                                                                                                  |
| `sessions:manage:self`                                               | sessions                                                                                                                                      |
| `grants:manage:self`, `oauth:approve:self`                           | connected apps & consent (never grantable to an app)                                                                                          |
| `backups:read:self`                                                  | list/download own backups                                                                                                                     |
| `backups:write:all`                                                  | trigger instance backup snapshot (totals only)                                                                                                |

Scopes match **exactly** (`:all` never grants `:self`). Session cookies and full PATs hold all scopes; anonymous holds only `:public` (`health:read:public`, `shared:read:public`, `session:*:public`, `oauth:use:public`). Missing/bad credential → `401`; missing scope → `403` naming it. Constant-time token comparison.

## Conditional requests (RFC 9110 §13)

- **Note ETags:** strong `ETag: "<updated_at>"` (+≥1 ms per change; unchanged on no-op).
- **`If-Match`:** checked inside the write transaction on `PATCH`/`DELETE /api/notes/{id}` and `POST …/append`, `…/replace`, `…/links/rename` (`*` matches any; stale → `412 noteChanged`).
- **`If-None-Match`:** weak comparison (quoted, `W/"…"`, lists, `*`) on `GET /api/notes/{id}` and polled collections (`notes`, `notes/named`, `backlinks`, `links`, `properties/{name}/history`, `activity`, `activity/count`, `tags`, `views`, `trash`, `pins`, `spaces`, `templates`, `recurring`, `shares`) → `304` + `ETag` + `Cache-Control: private, no-cache`.
- **`Cache-Control: no-store`:** `GET /api/shared/{token}`, `GET /api/export`, `GET /api/backups/{name}`.
- **Shared redaction:** `GET /api/shared/{token}` replaces blocks with `pad-shared` refs and returns only shared notes (filtered before limit) and displayed tags — owner queries, formulas (unnamed totals), unshared history, and authors/revisions never leave the server.

## Media types & PATCH (RFC 9110 §8.3, RFC 6839, RFC 5789, RFC 7396)

- JSON endpoints accept `application/json` and `*/*+json` (incl. `application/merge-patch+json`); unknown types return `415 unsupportedMediaType`.
- `PATCH /api/notes/{id}` accepts JSON or `text/plain` (`Accept-Patch: application/json, text/plain`).
- `PATCH /api/views/{id}` accepts `application/merge-patch+json` and `application/json` (`Accept-Patch` lists both); `options` merges per RFC 7396 except `groupBy` below.

## Exceptions

Deliberate RFC departures. `test/http.test.ts` checks every named endpoint exists in `/openapi.json`; `No Location`/`No If-Match`/`No 415` prefixes exempt those rules.

| Exception                                                        | Standard                | Endpoints                                                                                                                                                                                                                                                                                                                                             | Reason                                                                                                           |
| ---------------------------------------------------------------- | ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `{ error, message }` instead of Problem Details                  | RFC 9457                | all                                                                                                                                                                                                                                                                                                                                                   | Clients branch on `error` (`src/shared/errors.ts`) and read `message`.                                           |
| Bare `updated_at` accepted in `If-Match`                         | RFC 9110 §13.1.1        | `PATCH /api/notes/{id}`, `DELETE /api/notes/{id}`, `POST /api/notes/{id}/append`, `POST /api/notes/{id}/replace`, `POST /api/notes/{id}/links/rename`                                                                                                                                                                                                 | Scripts/agents pass `updated_at` unquoted; quoted/weak/`*` also work.                                            |
| `text/plain`/form/untyped stored as raw note body                | RFC 9110 §8.3, §15.5.16 | `POST /api/notes`, `PATCH /api/notes/{id}`, `POST /api/notes/{id}/append`                                                                                                                                                                                                                                                                             | `curl -d` sends form-encoded and pipes send `text/plain`/none; stored byte-for-byte.                             |
| JSON endpoints accept `text/plain`/form/untyped                  | RFC 9110 §15.5.16       | `POST /api/notes/{id}/replace`, `POST /api/notes/{id}/links/rename`, `POST /api/notes/{id}/share`, `POST /api/views`, `PATCH /api/views/{id}`, `POST /api/views/{id}/copy`, `POST /api/import`, `POST /api/activity/reviewed`, `POST /api/activity/revert`                                                                                            | Tolerates `curl -d '{…}'`/untyped clients; `415` rejects `multipart/form-data`, `xml`, `octet-stream`, etc.      |
| Actions are `POST` sub-resources                                 | RFC 9110 §9.3           | `POST /api/recurring/run`, `POST /api/recurring/{id}/skip`, `POST /api/notes/{id}/append`, `POST /api/notes/{id}/replace`, `POST /api/notes/{id}/links/rename`, `POST /api/notes/{id}/restore`, `POST /api/notes/{id}/share`, `POST /api/views/{id}/copy`, `POST /api/views/{id}/restore`, `POST /api/activity/reviewed`, `POST /api/activity/revert` | Atomic server ops (append, exact edit, bulk link rewrite, restore, idempotent share, copy, batch review/revert). |
| `groupBy` replaces wholesale when `by` is present (`retainKeys`) | RFC 7396                | `PATCH /api/views/{id}`                                                                                                                                                                                                                                                                                                                               | Prevents stale grouping keys when switching `prefix`/`tags`/`checklist`.                                         |
| Views carry no version (`ETag`/`If-Match`)                       | RFC 9110 §13            | `PATCH /api/views/{id}`, `DELETE /api/views/{id}`                                                                                                                                                                                                                                                                                                     | Per-key `options` merge rarely conflicts; conditional writes apply to notes only.                                |
| View `Location` has no `GET /api/views/{id}`                     | RFC 9110 §10.2.2        | `POST /api/views`, `POST /api/views/{id}/copy`                                                                                                                                                                                                                                                                                                        | `Location` names `/api/views/{id}` (`PATCH`/`DELETE`); reads fetch `GET /api/views`.                             |
| No Location on registering an OAuth client                       | RFC 7591                | `POST /oauth/register`                                                                                                                                                                                                                                                                                                                                | RFC 7591 returns client metadata + `client_id` with no fetchable resource.                                       |
| No If-Match on restoring a trashed note                          | RFC 9110 §13.1.1        | `POST /api/notes/{id}/restore`                                                                                                                                                                                                                                                                                                                        | Trashed notes are immutable until restored.                                                                      |
