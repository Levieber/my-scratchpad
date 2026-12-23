// The agent quick-start served at /llms.txt: what an agent needs to use the API without reading
// the OpenAPI document.
import { formatComponentsMarkdown } from "@/shared/components";
import { ERROR_CODES } from "@/shared/errors";
import { FORMULAS_VERSION } from "@/shared/formula";
import { DIALECT } from "@/shared/markdown";
import { MAX_PINS } from "@/shared/pins";
import { TRASH_DAYS } from "@/shared/trash";

export const llmsTxt = (base: string) => `# Scratchpad

> A personal scratchpad shared by a human and their AI agents. Plain JSON over HTTP.

Base URL: ${base}
OpenAPI: ${base}/openapi.json
Auth: send \`Authorization: Bearer <token>\` using an OAuth access token (\`padat_...\`) or a personal access token (\`padpat_...\`).
Browsers instead sign in for a session cookie (POST /api/session {username, password}, GET/DELETE /api/session, GET /api/sessions, DELETE /api/sessions/:id); agents and scripts use OAuth or personal access tokens.
Apps sign a person in with OAuth 2.1 + PKCE S256 (discovery: GET /.well-known/oauth-authorization-server; register: POST /oauth/register; the person approves on /oauth/authorize; POST /oauth/token); the access token is a bearer token with only the scopes approved, capped by the user's role. Connected apps: GET /api/oauth/grants, DELETE /api/oauth/grants/:id. Trusted redirect URIs: GET/POST /api/oauth/redirects, DELETE /api/oauth/redirects/:id. Personal access tokens: GET/POST /api/tokens, DELETE /api/tokens/:id.
Every route needs one scope (\`<resource>:<action>:<modifier>\`, see \`x-pad-scope\` in /openapi.json); a credential without one gets 403 forbidden naming it.
Attribution: a signed-in browser, OAuth grant, or personal access token writes with its bound attribution, whatever headers say. An agent may add \`X-Pad-Model: <the id of the model it is>\` with a bearer token. Notes, revisions and activity answer \`author\`, \`client\`, \`caller\` and \`model\` (null when unknown).

## Endpoints
- GET    /api/notes?q=&author=&client=&caller=&model=&tag=&parent=&sort=&tz=&limit=&offset=   list / full-text search; parent=<id> (or none) lists the pages under it; records=true includes the notes under a kind:records page, which a plain list leaves out
- GET    /api/notes/named?name=   the live note \`name\` is the id of (byId) and those titled it (byTitle), ignoring case: how a note is named by \`into\` and \`from\`
- POST   /api/notes            {title?, body, tags?, id?, parent_id?}  (or text/plain body); a client-chosen \`id\` makes a retry safe: the repeat is refused with 409 noteExists (MCP: scratchpad_create takes \`id\`; scratchpad_search takes \`offset\`)
- GET    /api/notes/{id}
- PATCH  /api/notes/{id}       {title?, body?, tags?, parent_id?}  (parent_id null: to the top)
- POST   /api/notes/{id}/append {text}  (or text/plain)
- POST   /api/notes/{id}/replace {edits: [{old, new, replace_all?}]}   exact-text edits in order, all or none: change a few lines of a long note without sending it whole (409 matchNotFound / ambiguousMatch name the edit)
- DELETE /api/notes/{id}       to Recently deleted for ${TRASH_DAYS} days (only when the user asks); POST /api/notes/{id}/restore brings it back
- GET    /api/notes/{id}/backlinks         the notes that link to it with [[its title]] or [[its id]]
- GET    /api/notes/{id}/links             its own links in order, each {target, text, note: {id, title} or null when no note has that id or title}
- GET    /api/notes/{id}/links/rename?from=<old>   live notes whose [[<old>]] links a rename would rewrite (empty if any live note still has <old>)
- POST   /api/notes/{id}/links/rename {from}       rewrite every live note's [[<old>]] / [[<old>|text]] to this note's current title (when no other live note has <old>), recording a revision per changed note; answers the changed notes
- GET    /api/notes/{id}/revisions         history, newest first (who changed it, lines +/-)
- GET    /api/notes/{id}/revisions/{rev}   one revision with its body
- GET    /api/notes/{id}/properties/{name}/history?date=&since=&until=&author=&order=&limit=&tz=   each time a property was set, changed or cleared: value (null when cleared), delta, date, author, revision; dated by the property \`date\` names, else the day saved; \`since\`/\`until\` take YYYY-MM-DD or a range (this-year)
- GET    /api/notes/{id}/diff?from=&to=&since=   unified diff; default the latest change
- GET    /api/activity?author=&client=&caller=&model=&since=&target=&reviewed=&limit=&offset=   activity log of every write, newest first (\`author=agent\` for anyone but human); /api/activity/count counts them, /api/activity/{id} says what one changed. The user reviews and undoes them: POST /api/activity/reviewed and /api/activity/revert {ids} are theirs, not an agent's
- GET    /api/tags
- GET    /api/properties
- GET    /api/totals?q=&total=Name%3Dformula&group=&tz=   formulas over every note a search finds, overall and per group (\`group=category:\` or \`month:date\`); money keeps its currency; \`total\` repeats; see Formulas below
- GET    /api/components   available note components (TOML syntax, fields, canonical examples and sample data); /api/components/{name} answers one alone
- GET    /api/docs?q=&lang=, GET /api/docs/{name}?lang=   how to use the scratchpad, in pages (\`lang\`: en or pt-BR): list or search them, then read one
- GET    /api/views, POST /api/views {name, query, layout?}, PATCH /api/views/{id} {name?, query?, layout?, options?}, POST /api/views/{id}/copy {name?}, DELETE /api/views/{id}, POST /api/views/{id}/restore   saved searches and how the app shows them; a name another view has (one deleted too) is refused, never overwritten. \`options\` merge (RFC 7396), but a \`groupBy\` naming its \`by\` replaces the old one
- GET    /api/trash   Recently deleted notes and views; DELETE /api/trash/notes/{id} or /api/trash/views/{id} ends one for good (only when the user asks)
- GET    /api/export?q=&author=&client=&caller=&model=&tag=&history=   the user's notes with their history, views and pins, as one JSON archive (a backup; how to move between deployments)
- POST   /api/import   an archive from /api/export (or a bare array of notes); notes whose id exists are skipped, so importing twice is safe. GET says how large it may be
- GET    /api/backups, GET /api/backups/{name}   the server's scheduled backups (export archives, gzipped), newest first; read-only
- GET    /api/pins, PUT /api/pins/{id}, DELETE /api/pins/{id}   the user's pinned notes (at most ${MAX_PINS}): what matters most right now
- GET    /api/spaces   top-level areas (live notes tagged \`kind:space\`), pinned first then latest descendant activity, with description, note_count, last_activity_at and optional checklist progress
- GET    /api/templates   notes tagged \`kind:template\`, pinned first then by title; \`POST /api/notes {template: <id or exact title>, title?, body?, tags?, now?}\` makes a note from one: its title, body and tags (without \`kind:template\`), with {{date}} (YYYY-MM-DD), {{time}} (HH:MM), {{datetime}} and {{title}} filled in and any other {{…}} left as written; \`now\` is your clock as an ISO string with its offset, UTC when left out; two templates with one title are refused (\`ambiguousTemplate\`): send the id. Only a create takes \`template\` and \`now\`
- GET    /api/recurring, POST /api/recurring/run, POST /api/recurring/{id}/run, POST /api/recurring/{id}/skip   recurring notes: a template (\`kind:template\`) tagged \`every:<daily|weekly|monthly|yearly|Nd|Nw|Nm|Ny>\` and \`next:YYYY-MM-DD\` (optional \`until:\`, \`tz:<IANA>\`, \`into:<page id or title>\`) makes a note when \`next\` has come and moves \`next\` on; the server does it at start and every hour. Create or edit the schedule with an ordinary note write; \`run\` makes what is due now (answers \`{created}\`), \`{id}/run\` makes that one's next note now, \`skip\` moves \`next\` on without a note
- GET    /api/shares, GET|POST|DELETE /api/notes/{id}/share {embeds?, links?}   read-only links anyone can open without the token (\`url\`). Only share or revoke when the user asks: a shared note is public to whoever holds its link. \`embeds: true\` also shares the notes its embedded views show, \`links: true\` the notes it links to

Every note carries \`progress: {done, total}\`, counted from its markdown checkboxes (outside code fences; an empty \`- [ ]\` is a placeholder, not a task).
A note's role is a \`kind:<role>\` tag (a property): \`kind:space\` makes it a Space, and \`kind:records\` makes a page of records: the notes under it, at any depth, are left out of a plain list (no query, tag, author or \`in:\`) and its count, and found by a search, by \`parent=<its id>\` or with \`records=true\`. A bare \`#space\` or \`#records\` is an ordinary tag. To make a Space, create a note with the tag \`kind:space\`. \`kind:template\` makes a template: its checkboxes show no progress, since the notes made from it show theirs.
Notes nest as pages: \`parent_id\` is the page a note is under (null at the top) and \`subpages\` how many are under it. To file notes under a project page, create them with its \`parent_id\`.

## Note bodies
${DIALECT}
The user reads notes rendered and ticks checkboxes there: a tick changes only that line's \`[ ]\`/\`[x]\`. Write task lists as \`- [ ] item\` so they can be ticked.

## Components
${formatComponentsMarkdown()}

## Formulas
A view's totals are lines of \`Name = formula\` over every note of a search: \`Spent = abs(sum(amount))\`, \`Bills = count()\`, \`Average = round(avg(amount), 2)\` (formulas v${FORMULAS_VERSION}). Functions: sum, avg, min, max, count, round, abs, if, percent, whole, total (\`total("#budget", sum(limit), match: "category")\` reads another search). Money counts in exact minor units and never converts: a sum over several currencies is one figure for each, and adding two currencies is \`400 invalidFormula\` with the \`position\` of the fault. A view's \`options.totals\` is the list of lines; a \`pad-view\` block takes \`totals\`, \`group = "month(date)"\` and \`tz\`, \`pad-total\` is a card of one, and \`pad-progress\` (\`label\`, \`query\`, \`current\`, \`target\`) a bar of a current total against a target (a value or a formula). A view has \`options.formulas\` (lines \`name = expression\`, computed for each note, e.g. \`days_left = days(today(), due)\`): \`GET /api/notes\` and \`GET /api/totals\` take \`formula=\` and \`input=name=value\` (both repeat), a list answers each note with \`computed\`, \`sort=<formula>\` orders by one, and totals aggregate them (\`sum(days_left)\`); a \`pad-input\` block (\`name\`, \`label\`, \`kind\`, \`value\`; also an item of a \`pad-row\`) is a value typed into the note that its views and totals read, edited by rewriting the block; a \`[[highlight]]\` rule may be \`when = "= formula"\` with \`on\`; functions added in v2: if, currency, number, money, today, date, days, months, sqrt, pow, iferror, periods, contains, same, next. Added in v3: \`running_sum(x)\` or \`running_sum(x, start)\`, a balance: as a formula for each note (\`balance = running_sum(amount, brl 100)\`) it adds in ascending order of the list's \`sort\` (required, and the same on \`GET /api/totals\` for a total that reads it) and each note shows its own currency; as a total with \`group=month:date\` each month holds everything up to it, and without a group it is the current balance (\`pad-total\`). A table shows as a list on a phone unless \`options.tableNarrow\` (TOML \`table_narrow\`) is \`scroll\` or \`stacked\`. Added in v4, reading a property's past from the note's revisions: \`history_first(p)\`, \`history_prev(p)\`, \`history_count(p)\` (entries), \`history_distinct(p)\` (different values), \`history_at(p, "-365d")\` for each note, and \`history("Rent", "amount", max(value))\` over one note's changes (rows of \`value\`, \`delta\`, \`date\`; \`"this"\` needs \`this=<id>\`). Full reference: GET /api/docs/formulas.

## History and concurrent edits
Every change is kept as a revision; saves by one author from one client, caller and model within 5 minutes are one revision. To see what the user changed since you last read a note, \`GET /api/notes/{id}/diff?since=<the updated_at you read>\`.
On POST /api/notes, PATCH, append and replace, \`?links=id\` stores the [[Title]] links in the text sent as [[id|Title]] (a link naming no note stays as written; without it, text is stored as typed); an id keeps the link on its note after a rename.

Note responses carry \`ETag: "<updated_at>"\`. Send it back as \`If-Match\` on PATCH, replace, append or DELETE to refuse overwriting or deleting a change made meanwhile (412 noteChanged: fetch, merge, retry), or as \`If-None-Match\` on \`GET /api/notes/{id}\` to get \`304\` when unchanged. Prefer append without \`If-Match\` for logs: it never conflicts.
List, tags, views, spaces, templates, pins and shares carry a weak \`ETag\`; a client that polls sends it back as \`If-None-Match\` and gets \`304\` with no body while nothing was written.

## Search
\`q\` takes operators: \`#checklist #launch\` finds launch checklists; repeat \`tag=\` to require several tags. \`author:human\`, \`author:agent\` (anyone who isn't the human) or \`author:<name>\` narrows by who created the note, \`client:mcp\`, \`caller:claude-code\` and \`model:claude-opus-5-5\` by where it was created from. \`#status:*\` is any value of a tag prefix, \`#a|#b\` either tag, \`in:<page id or title>\` the notes under a page at any depth (\`in:"Two words"\`; a title names the latest updated note with it), and a leading \`-\` excludes: \`-#log\`, \`-author:human\`, \`-client:mcp\`.

A prefixed tag is a property (\`due:2026-12-20\`, \`pages:320\`, \`amount:brl-42.50\`): a date, a number, money (ISO 4217 code, then the amount, with a decimal point) or text. \`#amount<0\`, \`#pages>=300\`, \`#due<2026-12-20\`, \`#amount<brl-100\` compare it (a plain number fits money in any currency, money only its own); \`#due<today\` is overdue and \`#due<=7d\` due within a week; \`#date:this-week\`, \`this-month\`, \`last-month\`, \`this-year\` are ranges. \`#abs(amount)>=100\`, \`#abs(amount)=20\` compare a number's magnitude, sign aside (\`=\` only with \`abs\`; dates and text never match). Send \`tz=<IANA name>\` for those relative to today (UTC without). \`sort=due\` or \`sort=-due\` orders by a property, notes without it last; \`sort=-abs(amount)\` orders by magnitude; \`sort=title\`, \`tags\`, \`author\`, \`progress\` or \`updated\` (\`-\` for descending) orders by that column of the table, the five names being reserved. A saved view keeps its order in \`options.sort\` (\`{ "by": "due", "desc": true }\`), in every layout.

## Errors
Non-2xx responses are \`{ "error": "<code>", "message": "<english>" }\`. Branch on the code:
${ERROR_CODES.join(", ")}.

## Example
curl -s ${base}/api/notes -H 'X-Pad-Author: my-agent' -d 'Remember: rotate the API key on Friday'
curl -s '${base}/api/notes?q=api+key'
`;
