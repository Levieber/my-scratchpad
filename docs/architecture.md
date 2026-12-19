# Architecture

One rule shapes everything: **the HTTP API is the only way in.** People (PWA, CLI) and agents (MCP, curl, anything reading `/llms.txt`) use the same endpoints, so neither gets a capability the other lacks.

Everything but the PWA is written with Effect 4; why is in [effect.md](effect.md).

## Layout

Each folder of `src/` is one responsibility, and what it may import is enforced (below). The entry points stay at the root because installed things name their paths (`claude mcp add`, the systemd unit, Railway's start command, `bin`); each is a few lines of wiring.

```
src/
  server.ts, cli.ts, mcp.ts, services.ts   The API, `pad`, the MCP server over stdio (coding agents), and the API with the MCP server over HTTP (hosted clients) mounted on it.
  services.ts   The API and the MCP server over HTTP in one process, the latter calling the API over loopback: what Railway runs.
  shared/       Pure code every process uses, the PWA included: the API's shapes as Schemas (domain.ts), error codes (errors.ts),
                the texts of each language (i18n/), the export archive (archive.ts), the search language (query.ts), the formula language behind totals (formula.ts, [formulas.md](formulas.md)), the markdown dialect (markdown.ts), the note component registry (components.ts, TOML behind toml.ts), checklists,
                links, embeds, layouts, diffs and merges. Imports no process and no node:/bun.
  server/       The HTTP API: routes.ts (one `resource` per path), resource.ts, http.ts (reading requests, answering),
                docs/ (openapi.ts at /openapi.json, llms.ts at /llms.txt), pages.ts (the PWA under its CSP).
    storage/    SQLite + FTS5 through effect/sql, the only code that touches the database; knows nothing about HTTP.
                One file per area (notes, revisions, views, pins, shares, sessions, trash, transfer, activity, revert), composed by store.ts; migrations.ts.
  client/       The `Client` service over HTTP, used by the CLI and the MCP server.
  config/       Every env var and file under ~/.config/scratchpad, as Effect Config.
  cli/          `pad` (effect/cli): commands/ holds one file per area.
  mcp/          The MCP tools (tools.ts), what each does (handlers.ts), the server over stdio and HTTP; oauth/ in front of /mcp.
  web/          The React PWA. lib/ is plain logic tested without React; hooks/ how components read and act; components/ by
                feature (shell, notes, views, editor, share, settings) with shadcn's in ui/; index.css the only stylesheet.
public/         Files at the site root: service worker, manifest, icons.
integrations/   what coding agents are given: the skill, the instructions block, and the setup that wires one to a checkout.
test/           Mirrors src/, plus e2e/ (the PWA in a real browser); support.ts has the fixtures.
```

## Boundaries and adding a capability

Import boundaries (enforced by `test/architecture.test.ts`) and the step-by-step API-first checklist for adding a capability live in [`.agents/skills/architecture/SKILL.md`](../.agents/skills/architecture/SKILL.md). Type-only imports across boundaries are fine because sharing a type couples nothing at runtime.

## Routes

`resource(path, { GET, POST, … })` (`server/resource.ts`) makes a path one route: it dispatches on the method, wraps each handler in `guard` (the access check and error mapping) and answers other methods with `405` and `Allow`. A path param that is a secret goes in `redactedParams`, so the request log shows `REDACTED`. The server refuses to listen on a non-loopback address without `PAD_TOKEN`.

## Errors

Every non-2xx body is `{ "error": "<code>", "message": "<english>" }`. The code (from `shared/errors.ts`, also an enum in `/openapi.json`) is the contract; the message is for people and agents reading raw responses.

- A handler refuses with `yield* refuse(code, status, detail?)`.
- The store fails with tagged errors (`NoteNotFound`, `NoteChanged`, …); `guard` maps each to its code and status, and the `Failure` type lists everything a handler may fail with.
- A defect (a bug, a broken database) is logged and answered with `500 internal`.

Clients get `ApiError` (`client/client.ts`) carrying the status and code; the PWA reads bodies with `readError()`.

### Where the PWA catches errors

Nothing leaves a blank screen or raw JSON; each kind of failure is caught in one place:

- **Rendering** (a script that didn't download, a read in a shape nobody expected): `ErrorBoundary` (`shell/error-boundary.tsx`) around the whole app shows `CrashScreen` with Reload, after putting what was typed in the outbox (`keepTyped`). There is no Retry: `React.lazy` remembers a failed import, so drawing again would throw the same error.
- **Outside rendering** (an exception or a rejected promise nothing caught): `lib/uncaught.ts` listens on `window` and `UncaughtNotice` says so once, however often it repeats. `Unauthorized` and `Offline` are never crashes: the sign-in screen and the offline footer say them.
- **A read the server fails**: the one `FailedNotice` (`lib/failed-reads.ts`); errors the app catches itself (a refused write, a background poll) go through `handle` (`lib/failures.ts`).
- **An address that is no page** (`isAppAddress`, `shared/pages.ts`; a page, a note's address `/notes/<id>` or a shared note's `/s/<token>` is one): the server answers a browser (`GET` asking for `text/html`, outside `/api/`) with the app's own page and status `404`; `web/main.tsx` then shows `NotFoundScreen`, which mounts no app shell and asks the server nothing, so it shows signed out and offline too. Every other unknown path, and anything under `/api/`, answers the JSON `notFound`.
- **A note the address names that doesn't exist**: `MissingNoteNotice` on the notes, until dismissed or the person moves on. It asks to sign in first, since only the server can say the note is missing.

## Languages

The server, `pad` and MCP speak English; the PWA is in English or Portuguese (pt-BR). `shared/i18n/` holds the texts of each (`en/`, `pt-BR/`): errors, the activity log's words and the PWA's own (`web.ts`). An error is worded from its code (`wordError`), in `web/lib/api-error.ts`, where every request's failure is made. What a message says beyond its code is a named rule (`shared/rules.ts`, sent as `rule` and `params`) where an import or a parent is refused, so it is translated too; elsewhere it follows in English.

The PWA's language is the browser's unless chosen in Settings (`web/lib/lang.ts`). It is resolved once, as the app loads, so `t` is a plain object that a module-level constant may read, and choosing another language reloads the page. Dates, numbers and sorting take `locale` from the same module, never `undefined`.

A new text goes in both dictionaries, as a whole sentence (a function where it holds a value), never joined from parts, since word order differs. What a person wrote, tags, search operators and the API's names are not translated. The types and `test/shared/i18n.test.ts` refuse a missing text or one copied over in English, and `test/web/hardcoded-text.test.ts` one written out in `src/web/`; a name that reads the same everywhere is listed there. `test/web/unused-text.test.ts` refuses a PWA or activity-log text that nothing reads; the error texts need no such check, being looked up by code, one for each. It follows reads in the syntax tree, not by type: a section passed on whole counts as all read. Following references through `tsrs`'s API (`tsrs/async`; the sync one fails under Bun) would see into what receives it, at the cost of depending on a young API; worth it once the PWA passes sections around.

## Observability

- **Request id.** Every response carries `x-request-id`: the platform's own (`x-railway-request-id`), else a caller's, when it is a short run of plain characters; else one the server makes up.
- **One log line per request** (`requestId`, `method`, `path`, `status`, `durationMs`; `ERROR` for a 5xx). Never the query string (it holds what the user searched for) nor the Authorization header. Everything logged while handling a request carries its `requestId`.
- **JSON in production** (`NODE_ENV=production`), human-readable locally. Tests read logs through `testServer().logs`.
- **Health.** `GET /api/health` needs no token and reads a row (`Store.ping`): `200 {"ok":true,"version":"e0f454b"}` (the commit the server was built from, `dev` from source), or `503 unavailable`, with the driver's error in the log, never in the body. Railway waits for it on every deploy.

## Share links

`GET /api/shared/:token` needs no token: the 256-bit share token is the whole of the access. So it is `Cache-Control: no-store`, never cached by the service worker, shown as `REDACTED` in the log, and revoking it ends it everywhere at once. It answers only what a reader needs (title, body, `updated_at`; for an embedded view, the shared notes it shows with only the tags that view displays, never their ids or authors). A component block of the body is replaced by a `pad-shared` placeholder naming what the server resolved for it (`src/server/shared-body.ts`), so no search, formula or tag name of the owner's goes out; a note that isn't shared and one that doesn't exist look the same, and `[[links]]` lead only to shared notes. The page `/s/:token` adds `Referrer-Policy: no-referrer` and `X-Robots-Tag: noindex`, with no manifest and no service worker. Sharing with `embeds` or `links` shares those notes as members, revoked with it. Links are on `PAD_PUBLIC_URL`, since a client on loopback can't know the public origin. Everything else about shares needs the token.

## Sessions

The PWA holds no credential a script can read: it trades `PAD_TOKEN` for a random `HttpOnly` cookie (`src/server/session.ts`), stored as an HMAC keyed by the token, so changing the token ends every session and a copy of the database signs nobody in. The access check (`src/server/resource.ts`) takes either; with the cookie it also requires this server's `Origin` on writes and records them as `human`. A use is written down at most hourly, since every write moves the version the polls' ETags are made of. Rules for clients are in [http.md](http.md#authentication).

## Storage and migrations

Notes live in one SQLite table with an FTS5 index kept in sync by triggers. `Store` is a service on `SqlClient` (one connection); opening it turns on foreign keys and migrates before the store is handed out. Rows are decoded with Schemas; SQL failures are defects, so store signatures list only domain outcomes.

Schema changes are named migrations in `src/server/storage/migrations.ts`, applied in one transaction on startup and recorded in `schema_migrations`:

- Append to the end of `MIGRATIONS`; never edit, rename or reorder one that has shipped. Migrations only add ([`.agents/skills/risky-change/SKILL.md`](../.agents/skills/risky-change/SKILL.md)).
- Only `0001` and `0002` use `IF NOT EXISTS` (how databases older than named migrations adopted them); new ones must not.
- A migration that transforms data gets a test in `test/server/migrations.test.ts` (`onFreshDb` + `migrateWith`).

## History

Every create and content change (title, body, tags; not pinning, which lives in `pins` and leaves `updated_at` alone) is written to `note_revisions` in the same transaction, attributed to the request's author, client and caller ([http.md](http.md#who-and-where-from)), the credential's, and the model it names, which `runAs` sets before the handler runs and the storage reads from `WritingFrom` (`storage/origin.ts`), so a new write needs no argument for it. Saves by one author from one place within `REVISION_WINDOW_MS` (5 minutes) fold into the latest revision, so autosave records sessions, not keystrokes. Each revision stores its full content, so diffs are computed on read and any revision can be restored with a plain PATCH.

### Reverting

`POST /api/activity/revert` (`server/storage/revert.ts`) undoes activity entries, newest first, each by its inverse through the same storage functions a person's write uses, as `human`. It never overwrites a later change: an entry is undone only while what it left is still there (an edit's revision is the note's content, a move's page is its page, a view has its settings), and a delete, share or pin only while the person hasn't chosen again since. A note whose link came with another's (`via`) is shared again only by that one's. What is already as it was counts as undone, so asking twice is safe. Anything else is left whole and answered in `needs_hand` with a reason (`REVERT_REASONS` in `shared/activity.ts`), and the rest still goes. A new kind of activity entry needs its inverse here: the `switch` on its action doesn't compile without one.

### The trash

A delete never removes a row: it stamps `deleted_at` on the note or view, and only `DELETE /api/trash/{notes,views}/:id` or `TRASH_DAYS` (30, `shared/trash.ts`) removes it, swept hourly. **Every storage read of notes or views says `deleted_at IS NULL`** (`ALIVE` in `storage/rows.ts`); new queries must too. A note in the trash reads as not found everywhere but restore and purge, and its id (or a view's name) stays taken. A page in the trash reads as no parent for what was under it, while the stored `parent_id` stays, so a restore puts it back; an edit writes `parent_id` only when asked. Deleting a note revokes its share link; its pin stays hidden for the restore. The export leaves the trash out unless `deleted=true`.

## Concurrent and offline writes

A note's `updated_at` is its version: responses carry it as `ETag`, `GET /api/notes/{id}` answers `304` to a matching `If-None-Match`, and every write to a live note (`PATCH`, `DELETE`, `append`, `replace`) honours `If-Match` (`412 noteChanged` when stale). `Store.update` always advances `updated_at` by at least a millisecond on real changes and keeps it unchanged on a no-op. `POST` accepts a client-chosen `id` (`409 noteExists` if taken), which makes a create safe to retry. Requests run concurrently, so every check-then-write runs in one `sql.withTransaction`.

The PWA builds offline editing on those two rules (`web/lib/outbox.ts`, `sync.ts`, `merge-fields.ts`):

- Every save (and delete) goes into an **outbox** in localStorage first, with the version it started from; lists show the outbox applied.
- The **syncer** sends it in order whenever it can. A `412` fetches the note, merges three-way — plain tags as a set diff and `name:value` properties per name (`shared/tags.ts`), body line by line (`shared/diff/merge.ts`), keeping the local title while surfacing a concurrent rename in the banner — and retries; where both sides changed the same lines, both are kept between git-style markers (tagged with the other side's author when available) and parsed (`shared/diff/conflicts.ts`) into one-click resolution blocks in both Read and Write views.
- A note soft-deleted elsewhere while edited here is first restored (`POST /api/notes/{id}/restore`) and merged to preserve its id, backlinks and history; if restore fails (`404` purged or `403` forbidden), it falls back to creating a fresh copy with a new id (dropping an inaccessible `parent_id` if needed).
- The service worker serves cached GETs offline, marked `x-pad-offline`.

## State in the PWA

Each kind of state has one home, as low as what needs it:

- **What the server has** is read through TanStack Query (`web/lib/queries.ts` keys: origin, area, parameters), polled every 5 s while visible. Queries don't retry `Unauthorized` (the sign-in screen takes the app's place) or `Offline`.
- **Note writes** never go through Query: they go into the outbox, and each one the server accepts settles into the cache (`settle`); lists read with `withPending`, so an older answer never shows over an edit.
- **Pins and views** are optimistic `useMutation`s, rolled back on refusal.
- **The open note** is an `EditorSession` (`lib/editor-session.ts`) followed with `useSyncExternalStore`; its `commit()` stays synchronous so `beforeunload` always saves what was typed. A fresh copy replaces it only if newer and nothing is waiting.
- **The body's editor** is `NoteEditor` (`{ value, onChange, external, mode, readOnly }`): a new mode (a richer editor) is one more mode there.
- **The address** (`lib/routes.ts`, the one place it is read and built; `lib/router.ts`, the history state machine) holds `?view=…&q=…&layout=…&space=…&note=…`. Meaningful navigations (pages, saved views, opening/closing notes, following `[[links]]`) push history entries without duplicates; incremental updates (debounced search typing, layout and Space picks) replace in place; `popstate` restores page, search, Space, layout and open note while flushing unsaved edits.
- **How notes are shown** (`useLayout`, `chosenLayout` in `web/lib/layout-prefs.ts`): the layout the address or a pick named for the search in force, else this device's for its view (the picker's, kept per view in `localStorage`), else the view's own, else this device's preference. The view's menu sets the view's own, for every device. The address names the view in force by name (`?view=…&layout=…&space=…`), or else its search. A layout the app doesn't know shows as the list. A board's columns are tags (`groupBy`), never fields of their own, so moving a card changes its tags through the outbox. Without a `groupBy`, or `status:` without `columns`, they are todo, doing, later, done; `hideNone` hides the column for notes in none of them, not the notes (the search and the list still have them). A view's chip shows its layout's icon (`LayoutIcon`, the picker's). Sections shows the same groups stacked, each a sheet with a compact list; both read `groups` (a group's `limit`, warned of and never enforced, and `latest`) through `useGroups`, and a board with `rowsBy: space` lays a row per Space on a wide screen while every Space shows, under one heading per column: a rule is for the whole group, not for its part in a Space. A note's Space is `space_id` from the API; the Space track narrows the list with `space=` beside the search, not in it.
- **Signed out, nothing is asked for.** Before the first render, `web/lib/session-gate.ts` decides from what is already on the page, asking nothing: the server writes `<meta name="pad-auth" content="required|none">` into every page it serves (`server/pages.ts`, the same page for everyone, since `public/sw.js` keeps it), and a readable `pad_signed_in` cookie, holding no secret, goes beside the session's. With no token asked, or with the marker, the app opens at once; otherwise the sign-in screen (`shell/sign-in-screen.tsx`) is all that mounts, at the address the person opened, so nothing polls behind it. A `401` shuts the gate, clears the marker and what was cached to read offline, puts what was typed in the outbox and shows that screen. The marker is only a hint: the server checks the session alone. It sets both cookies on sign-in and takes both away on sign-out, and a refusal touches neither, since one that arrives after a later sign-in would take the new session's. The marker's value is another for each sign-in, so a `401` answering a request sent before the latest one, in this tab or another, sends it again. Signing in is told to the browser's other tabs through `web/lib/tab-signals.ts` (a `BroadcastChannel`), without the token. The gate stays shut on a shared note's page, whose borrowed layouts would otherwise ask for what takes a session.
- **One layout, every place.** The main list, an embedded view and a shared page all show notes through `NoteLayout`. A place passes what it shows (`Listed`) and how it differs as `LayoutSettings` (editable or read-only links, sections, columns, where options are kept); a component reads those, never where it is. What a place may not do is a setting, not a copy.
- **Lazy chunks**: Settings, History, the table and the markdown renderer sit behind `React.lazy`; the page prefetches them (`builtFiles` in `server/pages.ts`) so the service worker has them offline.
- Before adding a library, measure it against what it replaces: Query is here because it drops answers overtaken by newer requests; Router, Form, Virtual, Hotkeys, DB and Store were measured and left out as overlapping something smaller already here.

## Note bodies

**The body is markdown, byte for byte, and that is part of the API contract.** Agents and the CLI read and write it, `progress` counts its checkboxes, history and merges are line-based, and the export carries it. Nothing rewrites markdown on save: a tick changes one character of one line, and the Write view's helpers write what a person would have typed.

- **The dialect** is written once, in `shared/markdown.ts`, and served in the OpenAPI document and /llms.txt: CommonMark, GFM task lists, tables, strikethrough and autolinks, plus versioned pad extensions (`[[links]]`, TOML component blocks from `shared/components.ts` — `pad-view`, `pad-stat`, `pad-total`, `pad-progress`, `pad-history`, `pad-chart`, `pad-form`, `pad-row` — with legacy `pad-view` `key: value` compatibility). New syntax is additive only: it gets the next dialect version and must read as plain text where it isn't understood.
- **Note components** live in one shared registry (`shared/components.ts`), parsed via `shared/toml.ts` (the only file allowed to import `smol-toml`, checked by `test/architecture.test.ts`). The PWA (`components/notes/note-components.tsx`), shared pages (`server/shares.ts`), `GET /api/components`, `/llms.txt`, `pad components`, and `scratchpad_components` all read it, so a new component is one registry entry plus its renderer. Unknown components and newer fence versions render as code blocks; parse errors are shown only to editors.
- **The renderer** is TanStack Markdown behind one component (`components/editor/note-markdown.tsx`). It escapes raw HTML and drops `javascript:` links, so no sanitizer runs. Code highlighting's output is set as HTML, so it is a trust boundary too (`test/web/note-markdown.test.tsx`). An image is shown as a link: nothing loads from an address a body names.
- **Links between notes** are read by `shared/links.ts`, the same reading the server's backlinks use: an id first, else the latest note with that title, never inside code. Which note a link names is the server's to say (`GET /api/notes/{id}/links`, the resolution backlinks and shared pages use): the Read view draws a link missing only when the server says no note has that id or title, never because it couldn't ask.
- **Click to tick.** The Nth rendered box toggles the Nth task as `shared/checklist.ts` counts them; where the two readings could disagree the boxes stay read-only rather than tick the wrong line. `test/web/markdown-corpus.test.tsx` checks the counts agree (`PAD_CORPUS=<export file>` runs it on real notes, which stay out of the repository).
- **The CSP.** `server/pages.ts` serves every page with a `Content-Security-Policy` (this site only, no framing; inline styles allowed for Base UI and Sonner). `test/server/pwa.test.ts` and `test/e2e/csp.test.ts` hold it.
- A WYSIWYG editor would first have to round-trip every note in the corpus unchanged.

## Styling the PWA

Tailwind v4 utilities on the elements; screens import only the design layer (`src/web/components/shell/`), which wraps the primitive library adapter in `src/web/components/ui/` (shadcn's components on Base UI today). The tokens and frame are in [design-system.md](design-system.md) and the component catalog in [design-components.md](design-components.md); this is the mechanics.

- `src/web/index.css` is the only stylesheet: Tailwind, the palette (shadcn's variable names, light and dark through the `dark` custom variant), and the `@utility` tokens (`focus-ring*`, `content-column`, `scroll-column`, `aligned-column`). No other CSS classes of our own.
- The breakpoint is `wide` (`wide:`/`max-wide:`, its exact complement, defined in `index.css`). Anything hidden until hover hides behind `desktop-mouse:`, so a phone always shows it.
- Tailwind is compiled at the version `package.json` pins through `scripts/tailwind.ts` (a Bun plugin on `@tailwindcss/node` and `@tailwindcss/oxide`), not `bun-plugin-tailwind`, which bundles an older compiler. Keep `tailwindcss`, `@tailwindcss/node` and `@tailwindcss/oxide` at one version. It scans `src/web/` only (the default would read `repos/`). Write classes in Tailwind's canonical form (`styles.test.ts` checks).
- **The design layer boundary (`test/architecture.test.ts`, `test/web/styles.test.ts`)**: only `components/ui/` imports `@base-ui/react`, and only `components/shell/` imports `components/ui/`. Every part names its role with a `pad-*` `data-slot` (never a bare library name, so no library's styles collide with ours) and exposes state only through `data-open`, `data-checked`, `data-pressed`, `data-disabled`, `data-highlighted` and `data-orientation`. Library quirks (such as Base UI's `data-popup-open` on triggers or `data-orientation` on vertical groups and tabs) are absorbed inside `components/ui/` and `components/shell/`, never at a call site.
- **Swapping the primitive library** (Base UI today; ui-sdk at 1.0, or another) means replacing the adapter files in `components/ui/` (and any thin prop translation in `components/shell/`) while keeping `components/shell/`'s props, `pad-*` slots and state attributes. Feature screens stay untouched, guarded by `test/web/design-layer.test.tsx` and the e2e suite.
- Adding a shadcn primitive while on Base UI: `bunx shadcn add <name>` (`--dry-run` first), point its `cn` import at `@/web/lib/utils`, prefix its `data-slot` names with `pad-`, and expose it through a role component in `components/shell/`. Keep the existing adjustments in `ui/`: `Input` and `Textarea` stay at 1rem at every width; `Toggle` holds the app's one pressed look; `Button` reads `data-open` rather than `aria-expanded`; `PopoverContent` is never wider than the room beside its trigger; popup triggers emit `data-open` via `OpenStateSlot`; Sonner takes its theme from the app. shadcn's `Table` isn't used (its wrapper breaks the sticky header).
- Files are kebab-case; hooks are `<name>.hook.ts`. In `src/web` (not `ui/`), a file over 200 lines of code fails lint: split it. Past about 8 props, a component takes a hook or a context instead.

## The PWA on a phone

- **Icons.** `public/icon.svg` and `icon-maskable.svg` are the sources; `bun run build:icons` renders the committed PNGs. iOS ignores SVG icons and paints transparency black, so its icon is opaque and full-bleed. Each manifest icon has one purpose (`any` or `maskable`, never both).
- **Text** in `rem`, nothing disables zoom; **fields** at least 1rem (iOS zooms into smaller ones); **grid columns** `minmax(0, 1fr)`; **targets** at least 24×24 px; `env(safe-area-inset-*)` keeps clear of the notch. `test/web/styles.test.ts` and `test/e2e/layout.test.ts` (320, 390 and 1280 px) hold them.
- Bun's dev server gives assets stable URLs, which the service worker then serves stale: unregister it, or test with `NODE_ENV=production`.

## Tooling

- `bun run lint`: oxlint (rules and types in one run, what needs types through `tsrs`: `correctness` and `suspicious` categories as `error`, `maxWarnings: 0`, plus selected `pedantic`/`perf` rules: `typescript/switch-exhaustiveness-check`, `typescript/no-misused-promises`, `eslint/eqeqeq`, `eslint/no-promise-executor-return`, `unicorn/prefer-array-find`, `unicorn/prefer-set-has`, `react/jsx-no-constructed-context-values`), oxfmt (formatting, sorted imports), knip (unused files, exports, dependencies). `bun run lint:fix` fixes what it can, one tool after the other, since both write the same files. Fix a finding rather than silence it. An exception lives where its context is: `oxlint-disable-next-line <rule> -- <reason>` above one line, or `/* oxlint-disable <rule> -- <reason> */` at the top of a file that needs it throughout. `oxlint.config.ts` is for global and generic configuration: rules for the project or for a kind of file, each with a comment giving the reason.
- The types are checked by `bun run lint`, with no `tsc`: TypeScript with `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitOverride`, `noFallthroughCasesInSwitch`, `noPropertyAccessFromIndexSignature`, `noImplicitReturns` (the same flags in `.railway/tsconfig.json`). A mistake the compiler reports isn't also a lint rule on TypeScript files.
- `bun run lint:iac`: what production runs on. `.railway/` (rules and types, apart from the app since it has its own packages: `bun install --cwd .railway` first), the `Dockerfile` (hadolint) and `scripts/*.sh` (shellcheck). CI's `iac-check`.
- `bun run lint:actions`: the GitHub workflows, for being valid (actionlint) and safe (zizmor: actions pinned to a commit, no token left in a checkout, Dependabot's cooldown). CI's `actions-check`.
- The tools of those two aren't npm packages: `mise.toml` pins them for CI and for `mise install`.
- Dependencies: [`.agents/skills/dependencies/SKILL.md`](../.agents/skills/dependencies/SKILL.md).
- `repos/` vendors upstream source for reference: `bun test` runs only `test/`, and every linter ignores it.
- `test/e2e/` drives the PWA in the system Chrome with `playwright-core`, against `testServer()`, for what a fake DOM can't show (offline, a tab closed mid-edit, late answers, layout). Without Chrome (`CHROME`, or `google-chrome`/`chromium` on the PATH) they are skipped.
- Tests build the production layers with `test/support.ts` (`testServer` on port 0, `testStore` with a `TestClock`) and run effects through the fixture's `run`. A process a test starts (`pad`, a server) gets its environment from `spawnEnv()` there, which drops the shell's `PAD_*` settings; CI runs the unit tests with some set.
- Laws (property tests, [`.agents/skills/implement-issue/SKILL.md`](../.agents/skills/implement-issue/SKILL.md) says when): `law()` from `test/laws.ts`, on [fast-check](https://fast-check.dev) under `bun test`; `test/web/outbox-laws.test.ts` is the example to copy. A law states what it claims, on whose word and what it leaves out, generates inputs, and either asserts on the output (`check`) or compares the code's observation with a model written apart from it (`run` and `model`; the model imports nothing from the code). Rare paths it must reach are `states`, each entered by a hand-built `constructed` input. Each law runs its constructed inputs, fixed seeds and one random seed; a failure prints the shrunk counterexample and a replay line (`PROPERTY_SEED=… PROPERTY_PATH=… bun test <file> -t "<law>"`).
