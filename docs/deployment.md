# Configuration and deployment

The settings, what production does differently, its log, and how Railway and Cloudflare are set up from code. Installing and updating a server is in the app's documentation, `src/modules/docs/server/manual/en/install-a-server.md`.

## Configuration

Read a setting in `src/config/` alone. A wrong value stops the start with the reason, an empty one counts as unset, and a secret is never printed.

**`src/config/settings.ts` lists every variable** that the code, the scripts and the tests read, with its default and what it does. A setting that isn't there fails a test.

**`bun run build:settings` writes the ones a person sets** into the app's settings page, in both languages, and into `.env.example`. Change the list, run it, and read the Portuguese page again.

### Client IP & rate limiting

Attempts to sign in are counted by address, so an address that a caller can choose would undo the limit:

- **`CF-Connecting-IP` is ignored** unless `PAD_TRUST_CF_PROXY` is set, since anyone who reaches the server directly can send it.
- **Of `X-Forwarded-For`, only the last address counts:** the proxy in front adds it, and the caller writes the others.
- **An IPv6 address counts as its `/64`,** the range that one host is given, so it can't change address inside it.

### Security headers

`src/app/server/security-headers.ts` adds them to every answer, and `SECURITY_POLICY` there turns one off alone. Three choices aren't obvious:

- **`Strict-Transport-Security` leaves out `includeSubDomains` and `preload`,** which would decide for the other sites of the same domain.
- **`/.well-known/` may be read from other sites,** since programs in a browser look there for how to sign in. So may the app's icons, which a dashboard or a list of links shows beside its address.
- **`Cross-Origin-Embedder-Policy`, `X-Download-Options` and `Expect-CT` are left out** on purpose.

## Logs & builds

In production (`NODE_ENV=production`), logs are one JSON line per event sharing `requestId` (`x-request-id` / `x-railway-request-id` / `cf-ray`). A request's line has its `method` and:

| Field        | What it says                                                                              |
| ------------ | ----------------------------------------------------------------------------------------- |
| `route`      | the route's pattern (`/api/notes/:id`), never the address; `*` for one that doesn't exist |
| `status`     | the HTTP status, with the error's `code` and `rule` when refused                          |
| `client`     | `pwa`, `pad`, `mcp` or `raycast`; `unknown` for anything else                             |
| `operation`  | the `pad` command or MCP tool the request is for, when it says (`X-Pad-Operation`)        |
| `durationMs` | the whole request; `dbMs` is the part spent in the database                               |

Accounts, notes, searches and tokens are never in it (`test/shared/server/observability.test.ts`). Find a request by its id, which its response carries as `x-request-id` and the clients show with an error ([clients.md](clients.md)):

```sh
railway logs --json | jq -c 'select(.annotations.requestId == "<id>")'
railway logs --json | jq -c 'select(.level == "error")'
```

Every line has `message`, `level`, `timestamp` and `annotations`, from the start (`server failed` when it can't) to `server stopped`:

- **Levels:** `INFO`, `WARN` and `ERROR` as the server writes them, in lower case as Railway hands them back.
- **By message:** `request` is the only one with the fields in the table. `tool` is one call of a tool on the remote MCP server: `tool`, `ok`, the error's `code` and `durationMs`, under the `requestId` that the requests it made to the API share. A local MCP server logs nothing: its calls show only as those requests. `job` is one run of a background job (`migrations`, at each start; `backup`, `recurring`, `trash`) with `ok` and `durationMs`. What jobs did (`backup taken`, `recurring notes made`, `trash emptied`), sign-ins (`oauth …`) and errors (`unhandled`, `database unavailable`) each have their own `annotations`, and lines written while handling a request also have its `requestId`.
- **More than a request's line says:** the trash and recurring jobs name the account's id, a skipped recurring note names its id and its `into:` value, `oauth …` lines name the app and its redirect addresses, and the first start prints the setup token once unless `PAD_SETUP_TOKEN` is set.
- **Plain text, which the server can't format:** a crash of Bun itself, and what the build in `scripts/start.sh` prints when it fails. In development, every line is.

**A summary of a period:** requests, refusals, errors and slow requests by route, client and command or tool, why they failed, and the jobs.

```sh
bun run logs:summary --since=7d --slow=300                    # from Railway, every deployment of the period
bun run logs:summary --since=7d --save=$HOME/logs-before.jsonl   # and keep a baseline, outside the repository
bun run logs:summary ~/logs-before.jsonl                      # a saved log, or any on stdin
```

For another question, ask Railway in its query language ([RailQL](https://docs.railway.com/observability/railql)); a field of `annotations` is `@annotations.<name>`:

```sh
railway observability query 'logs{message="request"} rollup histogram(@annotations.dbMs) by @annotations.route | p95' --since 7d --step 0
railway observability query 'logs{level=error}' --since 1d
```

`railway logs` suits following a request or a deploy: it reads one deployment, and only its last 500 lines unless `--lines` asks for more. Railway deletes logs after a time that depends on the plan: its [log retention](https://docs.railway.com/observability/logs#log-retention) has the current figures, so save a baseline before then.

### How it runs in production

- **It is compiled before it starts** (`scripts/builds.ts`), so that the bundler and Tailwind never stay in the server's memory.
- **One process serves the API and the remote MCP server,** on one port, since Railway charges for memory. Measure it with the container's `memory.current`: the process's own figure leaves out what the kernel holds for it.
- **What clients ask for again and again answers `304`** when nothing changed, and Railway compresses the rest.
- **It exits with `0` when told to stop,** so that a deploy doesn't look like a crash.

## Infrastructure as Code (Alchemy)

`.infra/alchemy.run.ts` describes the server on Railway, with its disk and bucket, and its address and protection on Cloudflare. Setting one up from nothing, tokens included, is in the app's documentation: `src/modules/docs/server/manual/en/railway-and-cloudflare.md`.

- **The project, the disk and the bucket are protected:** Alchemy refuses a plan that deletes or replaces one.
- **The server has no address of Railway's own,** since that one would go around Cloudflare.
- **A set of Cloudflare rules replaces the whole of its phase** in the zone, so look at the rules made by hand before deploying.

What to set before a deploy is in the app's documentation, `src/modules/docs/server/manual/en/settings.md`.

### Commands & safe adoption

```sh
bun install --cwd .infra
bun --cwd .infra run plan          # read-only diff
bun --cwd .infra run deploy --adopt  # adopt existing resources; verify plan first!
bun --cwd .infra run drift         # detect out-of-band dashboard drift
```

1. **Rehearse adoption:** run `alchemy deploy --adopt` against a throwaway Railway project before applying to production. Verify the plan shows existing `project`, `/data` volume, and `storage` bucket resources as **adopted** (never created or replaced).
2. **Verify edge:** check `/api/health` on the custom domain, confirm `publicDomain: false` leaves no Railway-generated `*.up.railway.app` domain exposing the origin, and scan the live domain with MDN HTTP Observatory (target: **A+**).
3. **Rollback:** set `publicDomain: true` (or restore the desired commit) and run `alchemy deploy` if the custom domain or edge rules need to be bypassed.

The database's migrations run as the server starts ([architecture.md](architecture.md#storage-and-migrations)). A change to the deploy is one that [could lose data](../CONTRIBUTING.md#a-change-that-could-lose-data).
