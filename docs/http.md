# HTTP standards

The HTTP API follows RFC standards so generic clients, caches, proxies, and agents behave predictably. Deliberate departures live in [Exceptions](#exceptions). `test/http.test.ts` checks `/openapi.json` against this contract.

## Method semantics (RFC 9110 §9)

- **Safe reads:** `GET` never mutates state.
- **Idempotent writes:** `PUT`/`DELETE /api/pins/{id}` and `DELETE /api/notes/{id}/share` are idempotent; repeating `DELETE` on a note/view/trash entry returns `404` once gone (RFC 9110 §9.2.2 governs state, not status).
- **Creation:** `POST` on collections/sub-resources (`/api/notes`, `/api/views`, `/api/views/{id}/copy`, `/api/notes/{id}/share`).
- **Partial update:** `PATCH` (RFC 5789) updates sent fields on `/api/notes/{id}` and `/api/views/{id}`; no-op note writes (`PATCH`/`replace`/`append`) leave `updated_at`, `ETag`, and history unchanged.
- **Unsupported method:** returns `405` with `Allow` (RFC 9110 §15.5.6).

## Status codes (RFC 9110 §15)

| Status | Meaning                                                                                                                                                                                                                                                 | Ref                              |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| `200`  | Read, update, restore, existing share link, import result                                                                                                                                                                                               | RFC 9110 §15.3.1                 |
| `201`  | Created; always carries `Location`                                                                                                                                                                                                                      | RFC 9110 §10.2.2, §15.3.2        |
| `204`  | Delete, unshare, pin/unpin; empty body                                                                                                                                                                                                                  | RFC 9110 §15.3.5                 |
| `304`  | Matching `If-None-Match`; carries `ETag`, empty body                                                                                                                                                                                                    | RFC 9110 §15.4.5                 |
| `400`  | Bad JSON, or invalid body/query/parent/layout/options                                                                                                                                                                                                   | RFC 9110 §15.5.1                 |
| `401`  | Missing/invalid credential (checked before preconditions so unauthenticated callers never see `304`/`412`)                                                                                                                                              | RFC 9110 §15.5.2                 |
| `403`  | Failed CSRF check on cookie write, or missing scope (`forbidden`, message names scope)                                                                                                                                                                  | RFC 9110 §15.5.4                 |
| `404`  | Unknown path or missing/trashed resource                                                                                                                                                                                                                | RFC 9110 §15.5.5                 |
| `405`  | Unsupported method; carries `Allow`                                                                                                                                                                                                                     | RFC 9110 §15.5.6                 |
| `409`  | Duplicate id/view name, pin limit, no space left for a file (`fileQuotaReached`), parts of one missing or wrong (`uploadIncomplete`, `uploadDamaged`), or failed `replace` match                                                                        | RFC 9110 §15.5.10                |
| `412`  | Stale `If-Match` (`noteChanged`)                                                                                                                                                                                                                        | RFC 9110 §15.5.13                |
| `413`  | Body too large (`payloadTooLarge`: 2 MiB default, 16 KiB auth/token routes, `PAD_MAX_IMPORT_BYTES` on import), a file over `PAD_MAX_FILE_BYTES` (`fileTooLarge`), or a note an edit, a template or a rename would make grow past 2 MiB (`noteTooLarge`) | RFC 9110 §15.5.14                |
| `415`  | Unknown `Content-Type` (`unsupportedMediaType`, lists accepted types; `PATCH` sends `Accept-Patch`), or a file whose name ends in a type that can't be attached (`fileTypeRefused`)                                                                     | RFC 9110 §15.5.16, RFC 5789 §3.1 |
| `422`  | Valid archive from a newer export format (`unsupportedFormat`)                                                                                                                                                                                          | RFC 9110 §15.5.21                |
| `5xx`  | `500` `internal`, `502` `backupsUnavailable` / `filesUnavailable`, `503` `backupsDisabled` / `filesDisabled` / `unavailable`                                                                                                                            | RFC 9110 §15.6                   |

A `400` lists every field or parameter that is wrong in `problems`; `message` is the first one's (`together`, `src/app/server/http.ts`).

## What is accepted all the same

A misspelled parameter or field, or a search with a condition or an operator that can't be read, is answered as usual with `X-Pad-Problems`: a JSON list of `Problem`, in ASCII, cut to fit a proxy's header limit. A header, since the lists are arrays with no place for it, and since a `304` carries it too. A saved note or view has them in its body as well. The names an endpoint knows are those of its operation in `src/modules/docs/server/api/openapi.ts` (`src/app/server/request-problems.ts`), so one missing from there is told as unknown; only the first level of a body is checked. An app's approval (`POST /api/oauth/authorization`) is refused instead.

## Authentication

Every route needs one of these, but for the few that someone without an account opens, such as a shared note, an invite and signing in:

- **A personal access token** (`Authorization: Bearer padpat_…`), for scripts. It has scopes, may expire, may be [limited to a tag](#limited-to-a-tag), and may say who its writes are by.
- **An OAuth access token** (`Authorization: Bearer padat_…`), for an app or an agent that someone approved. It is short-lived, and its refresh token changes at each use.
- **The browser's session,** a cookie that no script can read. A second one, `pad_signed_in`, holds no secret: it tells the page whether someone is signed in and which account it is, without asking the server.

Whatever its scopes say, a credential does no more than its owner's role allows. When `Authorization` is there, it alone counts. The server keeps the hash of each secret, and an export has none.

**A write with the cookie has to come from the app's own page** (`checkCsrf` in `src/modules/access/server/session.ts`). `Sec-Fetch-Site` decides when the browser sends it, and `Origin` otherwise. Requests with a token skip this, since no browser adds one by itself.

### Who and where from

Notes, versions and activity record the `author`, the `client` it was written through, the `caller`, which is the program that drove that client, and the AI `model`. What the server writes by itself, such as a recurring note, has no origin.

| Credential            | `author`                   | `client`                                                 | `caller`                   |
| --------------------- | -------------------------- | -------------------------------------------------------- | -------------------------- |
| Session cookie        | `human`                    | `pwa`                                                    | none                       |
| OAuth access token    | the approved one           | the approved one, or `X-Pad-Client` if there are several | the approved one           |
| Personal access token | its own, or `X-Pad-Author` | its own, or `X-Pad-Client`                               | its own, or `X-Pad-Caller` |

- **The credential's own always wins,** so a program can't write as another.
- **The model is only what the program says** (`X-Pad-Model`), since it can change between two writes. Nothing is decided by it.
- **Names are made alike** before they are kept: lower case, with dashes (`src/modules/access/domain/author.ts`).
- **`X-Pad-Operation`** names the `pad` command or the MCP tool, for [the log](deployment.md#logs--builds) alone.

## Signing apps in with OAuth

| Endpoint                                            | Purpose                                                                                                                                                                                                                                                       |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /.well-known/oauth-authorization-server`       | RFC 8414 metadata (`S256` PKCE only, `iss`)                                                                                                                                                                                                                   |
| `POST /oauth/register`                              | RFC 7591 dynamic registration (`client_name`, `redirect_uris`, `token_endpoint_auth_method`)                                                                                                                                                                  |
| `GET /oauth/authorize`                              | PWA consent screen (redirects to sign-in if needed)                                                                                                                                                                                                           |
| `POST /oauth/token`                                 | `authorization_code` + PKCE verifier, `refresh_token`; returns `{ error, error_description }`                                                                                                                                                                 |
| `POST /oauth/revoke`                                | RFC 7009: revokes grant                                                                                                                                                                                                                                       |
| `GET`, `POST /api/oauth/authorization`              | Consent screen read/submit (`oauth:approve:self`; `limit_tag` limits the app to a tag); returns `redirect_to`. The answer takes only the fields it describes, in the body: anything else is a `400`, since an ignored limit would approve more than was meant |
| `GET /api/oauth/grant`                              | Remote MCP token check (OAuth access tokens only; `id`, `name`, `scopes`, `limit`, attribution, or `401`)                                                                                                                                                     |
| `GET /api/oauth/grants`, `DELETE …/{id}`            | Connected apps & revocation (`grants:manage:self`)                                                                                                                                                                                                            |
| `GET`, `POST /api/oauth/redirects`, `DELETE …/{id}` | `env` (`PAD_OAUTH_REDIRECTS`) and `user` (`user_oauth_redirects`) redirect URIs (`grants:manage:self`)                                                                                                                                                        |

- **PKCE with `S256` is required** of every client, and a code works once, for a few minutes.
- **An address to return to has to match exactly.** Any app with a valid one may register. The person can approve only one on their own computer (`http://` on loopback), one in `PAD_OAUTH_REDIRECTS`, or one that their account trusts. Taking one out ends the codes on their way, and not the tokens already given: disconnect the app for that.
- **Some scopes are never given to an app:** managing sessions, connected apps and tokens, approving another app, and resetting a password (`GRANTABLE_SCOPES` in `src/modules/access/domain/oauth.ts`). A wrong request is explained on the approval page, and never sent back to the app's address.
- **The person confirms who the app writes as.** An app on their computer may suggest an author. One elsewhere may only suggest `human`, and none may pass for the PWA, `pad` or MCP. For the remote MCP server, the caller is the name of the app's site.
- **Clients that nobody approved are removed** after a time, and there is a limit to how many are kept. There is no CORS.
- **A refresh token used twice ends the whole sign-in,** since one of the two may be a thief's.

## Scopes

Format: `<resource>:<action>:<modifier>` (`src/modules/access/domain/scopes.ts` is the source of truth; each route declares its scope per method, in `src/app/server/routes.ts` or a module it assembles, and emits `x-pad-scope` in `GET /openapi.json`).

- `:self` = own data; `:all` = instance-wide (`backups:write:all` returns aggregate totals only; `users:*:all`/`invites:*:all` are admin-only); `:public` = anonymous principal.
- Scopes match **exactly** (`:all` never grants `:self`). `MEMBER_SCOPES`, `ADMIN_SCOPES`, `PUBLIC_SCOPES` (`src/modules/access/domain/scopes.ts`), and `GRANTABLE_SCOPES` (`src/modules/access/domain/oauth.ts`) define role/app boundaries.
- Session cookies and full PATs hold all non-public scopes; anonymous holds only `PUBLIC_SCOPES`. Missing/bad credential → `401`; missing scope → `403` naming it. Constant-time token comparison.

OAuth lifetimes (`CODE_TTL_MS`, `ACCESS_TTL_S`, `REFRESH_TTL_S`) and `AGENT_SCOPES` live in `src/modules/access/domain/oauth.ts`.

### Limited to a tag

A scope says what kind of data a credential uses; a limit (`{ "tag": "status:published" }`) says which notes. A personal access token takes `limit` (`POST /api/tokens`, `pad token create --tag`), and an app's grant takes `limit_tag` in the answer to `/api/oauth/authorization`. The consent screen offers it for an app that asks only to read, and starts from a `limit_tag` in the app's own request. A leading `#` is the tag's mark and is left out.

- **Reads only:** `notes:read:self` and `files:read:self`. Any other scope is refused when it is made (`400`) and ignored on a request.
- **Notes** without the tag, or in the trash, answer as if they didn't exist (`404`), in every list, count, link and total too. The tags a note has now decide.
- **Files** open and are listed only while the current text of a note it reads mentions them.
- **`403`, whatever note is named:** history, diffs, formulas that read history, and `GET /api/onboarding` (so `pad onboarding` and `scratchpad_onboarding` show it).
- **The text of a note is whole:** a link in it still shows the title of a note it can't open.
- **Stored** as JSON, the secret's hash marked `limited:`, so a version of the server that doesn't know of limits finds no such credential. A limit this version can't read reaches nothing.

## Choosing a credential for a client

- **Someone is there to approve it in a browser:** OAuth, as a public client with PKCE. It is narrow, shows in **Connected apps**, and ends alone.
- **A script or a webhook:** a personal access token, with a limit to one tag when it needs only some of the notes.

**Ask only for the scopes the client uses.** Those that delete, share, export or undo are apart, so that reading and saving never brings them along. When the client grows and gets a `403`, the message names the missing scope: show it, and let the person approve again.

**Keep it in** a file that only the person can read, replaced in one step, or in the system's store of secrets. **Never in** the browser's storage, an address, a note, an agent's configuration, a command's arguments, a commit or a log.

### `401` and `403`

- **`401`:** renew an OAuth token once and try again once. On `invalid_grant`, ask to sign in, and never loop. A refresh token works once, and using it twice ends the grant, so programs that share a sign-in take turns (`renewSignIn` in `src/client/oauth-file.ts`, `renewHeld` in `src/client/oauth.ts`).
- **`403`:** the credential is good and lacks a scope. Renewing doesn't help, and falling back to a wider credential is never right.

## Conditional requests (RFC 9110 §13)

- **Note ETags:** strong `ETag: "<updated_at>~<hash>"`. `updated_at` is the note's version (+≥1 ms per change; unchanged on no-op), and all that `If-Match` compares, so the ETag or `updated_at` alone both work. The hash covers what changes without the note: `parent_id`, `space_id`, `subpages` and `problems`.
- **`If-Match`:** checked inside the write transaction on `PATCH`/`DELETE /api/notes/{id}` and `POST …/append`, `…/replace`, `…/links/rename` (`*` matches any; stale → `412 noteChanged`).
- **`If-None-Match`:** weak comparison (quoted, `W/"…"`, lists, `*`) on `GET /api/notes/{id}` and polled collections (`notes`, `notes/named`, `backlinks`, `links`, `properties/{name}/history`, `activity`, `activity/count`, `tags`, `views`, `trash`, `pins`, `spaces`, `templates`, `recurring`, `shares`) → `304` + `ETag` + `Cache-Control: private, no-cache`.
- **`Cache-Control: no-store`:** `GET /api/shared/note`, `GET /api/shared/files/{id}`, `GET /api/export`, `GET /api/backups/{name}`, and the page of a share link with a preview.
- **`Cache-Control: private, max-age=31536000, immutable`:** `GET /api/files/{id}`, since a file's id never names other bytes.

## Links that carry a secret

The link to a shared note, an invite or a password reset is the whole credential, so the secret is kept out of what a host's log records:

- **A private address,** the default, has it after the `#`: `/s#<token>`, `/invite#<token>`, `/reset#<token>`. A browser sends no server that part, and the page passes it to the API in `X-Pad-Link` (`src/shared/domain/pages.ts`).
- **A standard address,** `/s/<token>`, is the owner's choice for a shared note alone. The server then knows the note as it answers the page, and gives its title and a preview to whoever shows the link.
- **Either form opens any link,** so going from private to standard keeps the secret. Going back takes a new one (`409 shareExposed`), since hosts may have logged it.
- **A heading to open at** comes after a `~` in a private address, and after the `#` in a standard one, so it reaches no server either.

**A visitor is served only what is shared.** Blocks come without their searches and formulas, figures count shared notes alone, and authors and versions are left out. A file opens only when the text the visitor is served mentions it, and any other is `404`, as if it didn't exist. Its address can't carry the secret, so the page reads each file and shows it from memory.

## Media types & PATCH (RFC 9110 §8.3, RFC 6839, RFC 5789, RFC 7396)

- JSON endpoints accept `application/json` and `*/*+json` (incl. `application/merge-patch+json`); unknown types return `415 unsupportedMediaType`.
- `PATCH /api/notes/{id}` accepts JSON or `text/plain` (`Accept-Patch: application/json, text/plain`).
- `PATCH /api/views/{id}` accepts `application/merge-patch+json` and `application/json` (`Accept-Patch` lists both); `options` merges per RFC 7396 except `groupBy` ([clients.md](clients.md#notes-and-views)).
- `POST /api/files?name=…` and `PUT /api/files/uploads/{id}/parts/{part}` take the bytes themselves, whatever `Content-Type` says: the name's ending decides the type. `GET /api/files/{id}` answers an image or a PDF to show and anything else as an attachment, so nothing uploaded runs as a page of this site: a PDF opens in the browser's own viewer, and `nosniff` keeps one that is really HTML from being read as a page.

## Exceptions

Deliberate departures from the standards, each with its endpoints and its reason: [contracts/http-exceptions.toml](../contracts/http-exceptions.toml).
