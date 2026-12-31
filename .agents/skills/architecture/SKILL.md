---
name: architecture
description: Decide where code goes and build a capability from the API to every client. Use when adding or changing an endpoint, a `pad` command, an MCP tool, a stored field or a feature of the app; when unsure which folder a file belongs in or what it may import; when splitting, joining or refactoring modules, or when code is hard to test; and when test/architecture.test.ts fails.
---

# Architecture

The HTTP API is the only way in. A person, a script and an agent get the same capability from it, by the same rules, and one account never reaches another's data.

## Put each file where it belongs

Code is grouped by subject (`src/modules/<subject>/`), then by where it runs. The folder says what may import it:

- **`domain/`:** the subject's rules and types, as plain functions. The server and every client use them, so they read no file, clock, network or database.
- **`storage/`:** its queries. It knows nothing of HTTP.
- **`server/`:** its routes. No client imports this or `storage/`.
- **`ui/`:** its part of the web app, which runs in a browser and has no Effect in it.

`src/app/` joins the subjects: the server, the store, the migrations, the page. `src/shared/` is for what no one subject owns, and doesn't import them back: code that one subject uses stays with that subject. The clients are `src/cli/`, `src/mcp/`, the `ui/` folders, and the connected apps in `integrations/apps/`.

`test/architecture.test.ts` holds these boundaries, and its message says why and what to import instead. Move the code to satisfy it. Adding a file to one of its lists of exceptions, or raising a count in it, is a decision for the user.

## Build a capability

Before you start, find the nearest capability and read it from its route to its clients. Check it against the steps and rules below before you follow it: the code can be wrong.

1. **Shape.** Write what the API takes and answers once, as schemas in `domain/`, and derive the types from them. Give an id a type of its own, so that it can't be passed for another. Done when no client or route writes the shape again.
2. **Rules.** Write each decision as a function in `domain/`, with its test. What depends on a search or on a page's ancestors stays in the query.
3. **Storage.** Write the queries as "Store data" says, and connect them in `src/app/storage/store.ts`. A new table or column, or a new way to delete: load `risky-change` first. Then follow a new field everywhere its row is copied or compared: the export and the import, history and undo, the activity log and what it says, a copy, the trash, and what a visitor of a shared note gets. **What was logged before the field existed doesn't know it:** undoing such a change leaves the field's value as it is, and undoing a creation counts an edit of the field as a change made since. Test both on a row that has a value there, since on an empty one the loss doesn't show.
4. **Route.** Declare what the method takes and answers as schemas (`src/modules/docs/server/api/operation.ts`), and ask for the narrowest scope that fits. Load `security`: signed out, without the scope, and as another account are each refused, and tested. Something a person can undo gets its inverse in `src/modules/activity/storage/revert.ts`.
5. **Description.** The route is in `src/modules/docs/server/api/openapi.ts`, with everything it can refuse. What an agent has to know before it reads that goes in `/llms.txt` too (`src/modules/docs/server/api/llms.ts`).
6. **Every client.** Add the call to `src/client/client.ts`, then go through the web app, `pad`, MCP and each connected app. Each one has the capability, or its reason not to in `contracts/clients.toml`: read what that client does today before you write the reason, and don't guess it. When a client uses the endpoint but not a new field of it, its text in that file says so. Asked for the API alone, do that for every client, and list in your report what each one shows meanwhile.
   - **The web app:** load `client-pwa`. A component reads and writes through a hook, a note is saved through the offline outbox, a failed request says so, and every text is in both languages.
   - **`pad`:** load `client-pad`. Stdout has only what the next command reads. Everything said about it goes to stderr, and a failure never exits 0.
   - **MCP:** load `client-mcp`. The tool's description says when to use it, and its hints say whether it changes or destroys something. A field added to an answer is optional in the tool's schema: an agent's program refuses the whole answer of an older server when a required one is missing.
   - **A connected app:** load `client-apps`. It asks for no more scopes than it uses, and works with an older or a newer server.
7. **See it work** in each client you changed, against `bun run dev`.

A departure from an HTTP standard goes in `contracts/http-exceptions.toml`, with its reason.

## Store data

What depends on the database in use is all in this part. Today that is SQLite, on one connection.

**Limit every query to whose data it is,** and every cache key, ETag, export and count. An id is no proof of whose a row is. Today that is `owner_id`. What is in the trash is left out too, unless the trash is what was asked for.

```ts
// Wrong: whoever knows the id reads the row, even from the trash
sql`SELECT id, name FROM labels WHERE id = ${id}`;

// Right: another account's id looks like one that doesn't exist
sql`SELECT id, name FROM labels
    WHERE id = ${id} AND owner_id = ${ownerId} AND deleted_at IS NULL`;
```

**Let no other write come between a check and the write that depends on it,** such as a limit, a name that must be unique, or a link that works once.

```ts
// Wrong: two requests can both count 7 of 8, and both add one
Effect.gen(function* () {
  if ((yield* countLabels(ownerId)) >= MAX_LABELS) return yield* new LabelLimit();
  yield* insertLabel(ownerId, name);
}).pipe(run);

// Right: the second waits, counts 8 and is refused
Effect.gen(function* () {
  if ((yield* countLabels(ownerId)) >= MAX_LABELS) return yield* new LabelLimit();
  yield* insertLabel(ownerId, name);
}).pipe(sql.withTransaction, run);
```

- **This works only because transactions wait for each other here.** On a database that runs two at once, both can count 7 inside their own. So where a constraint can hold the rule, such as a unique index, add it too.
- **Test it with something that waits between the check and the write.** Two requests at once can pass without the transaction, so that test proves nothing.

And for each of these:

- **A migration only adds,** and one that has shipped is never edited. It has to be right for the rows of every account.
- **Give every order a last column that never ties,** such as the id. Two rows with the same date otherwise change places, on a page and in a test.
- **Say what a credential limited to some notes sees** of a new table, in `src/app/storage/limit.ts`.
- **Test with a real store** (`test/support.ts`), never a pretend one.

## Rules, costliest first

**Keep it simple to change later, without building for a future that isn't here yet.** A schema, a module boundary or a use case's rule stays easy to evolve when each decision lives in one place, a stored shape can grow without moving or rewriting existing rows, and today's limits aren't baked into callers that another use case would have to undo. Leave a clean seam instead of a speculative layer.

**Expect a field to be missing from the answer.** The server and its clients are updated apart, and the web app keeps answers offline. The type says that the field is there, so the compiler doesn't warn. Try each client with an answer that lacks it.

```tsx
// Wrong: "Invalid Date" for an answer from before the field existed
<td>{new Date(label.renamed_at).toLocaleDateString(locale)}</td>

// Right: says nothing it doesn't know
<td>{label.renamed_at ? new Date(label.renamed_at).toLocaleDateString(locale) : "–"}</td>
```

**Work a thing out in one place, for every client.** A copy in one of them gives a different answer the day the rule changes. It goes in the API's answer when it needs the data, else in `domain/`. What a value can look like, such as a token or an id, is a rule too, even while only one client checks it.

```ts
// Wrong: the web app's own idea of "unused", which pad and agents don't share
const unused = labels.filter((label) => label.notes === 0 && !label.pinned);

// Right: the rule has a name, and each client imports it
import { isUnused } from "@/modules/labels/domain/labels";
const unused = labels.filter(isUnused);
```

**Pass a decision its values, and let the route read the clock and the store.** It is then tested with a line for each case, without a server.

```ts
// Wrong: in the route, where only a request at the right time can test it
Effect.gen(function* () {
  if (Date.parse(invite.expires_at) <= Date.now()) return yield* refuse("inviteExpired", 410);
});

// Right: a function in domain/, and the route that calls it
export const hasExpired = (expiresAt: string, now: number) => Date.parse(expiresAt) <= now;

Effect.gen(function* () {
  const now = yield* Clock.currentTimeMillis;
  if (hasExpired(invite.expires_at, now)) return yield* refuse("inviteExpired", 410);
});
```

These need no example:

- **Refuse with a code and a rule, never a sentence of your own.** The codes are in `src/shared/domain/errors.ts`. What a refusal says beyond its code is a rule in `src/shared/domain/rules.ts`, so that a client can say it in another language.
- **Fail with a tagged error for what a caller can handle,** such as "not found". A broken database isn't one: let it through, and don't catch every failure to answer with an empty list.
- **Give every list a limit,** as a named constant, and say when it was cut. Load `performance` for a new query: none runs once for each row of another.
- **Keep the text of a note as it was written,** byte for byte. Nothing rewrites it on the way in or out.
- **Read how Effect does it in `repos/effect/`** (start at `LLMS.md`), not from memory: its major versions differ. Import each module by its path (`effect/Effect`).

## Keep it portable

**Prefer what works in more places** over what ties us to one runtime, operating system, vendor or language. What we use today can be slow, abandoned or missing where we need to run tomorrow, and a standard is known by more people and tools. Take the first that does the job well:

1. **A standard:** the language, a web API that browsers, Node.js, Bun and Cloudflare's `workerd` share (`fetch`, streams, `crypto.subtle`, `URL`), SQL that more than one database reads, an open format or protocol.
2. **A `node:` module,** which Bun has too, and `workerd` in part.
3. **A library that runs in all of them.**
4. **What only one has,** such as `Bun.*`, when it is better in a way you can show: faster by a measurement, less code, or something the others can't do. Then:
   - **Keep it in one place,** behind a function named after what we need, not after the tool.
   - **Test what the function promises,** not how it does it, so that another implementation can take its place and pass the same test. What a client or a stored file relies on goes in `contracts/`.
   - **Say in a comment there** what it gives us that the portable way doesn't.
   - **Add it to `TIED` in `test/portability.test.ts`,** which fails on each use of Bun that isn't there and names what does the same elsewhere. Say why in the pull request.

```ts
// Wrong: only runs in Bun, for something every runtime has
const digest = (bytes: Uint8Array<ArrayBuffer>) =>
  new Bun.CryptoHasher("sha256").update(bytes).digest("hex");

// Right: the same answer in a browser, Node.js, Bun and workerd
const digest = async (bytes: Uint8Array<ArrayBuffer>) => {
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(hash, (byte) => byte.toString(16).padStart(2, "0")).join("");
};
```

- **Operating systems too:** join paths with `node:path`, start a program with a list of arguments instead of a line for a shell, and don't count on upper and lower case to tell two files apart.
- **Portable isn't a layer for later.** Don't write an adapter for a runtime that nobody uses: one function in one place is enough to change it.
- **Code that is already tied to one** stays until you have a reason to touch it. Don't copy it. `TIED` lists it: when it stops using Bun's API, take it off.

## Split, join or reshape modules

Aim for much behaviour behind a small interface, tested through that interface. The interface is everything a caller must know: the types, and also the order of calls, the errors, what is written together, and what is slow.

**Find out whether it is worth it:**

1. Start where changes happen: `git log --since="3 months ago" --name-only --format= -- src | sort | uniq -c | sort -rn | head -30`. A big file that nobody changes can wait.
2. Follow one idea through the code. Look for many small files to understand it, the same few values always passed together, one change that edits many places, and a test that reaches past the interface.
3. Imagine the module gone. If its complexity goes too, it only passed calls along: inline it. If every caller would need it again, keep it.

**Choose the shape:**

- **Size alone is no reason to split.** Split when each part has a name of its own, and a caller that needs only that part. Two halves that call each other's insides are one module.
- **Make a part replaceable when there are two of it.** A test's stand-in counts as the second when the real thing is out of our control: a bucket, the network, the clock. The database isn't.
- **Prefer** fewer functions and parameters, a value returned over an effect hidden, and what it depends on passed in.
- **Many callers will use it?** Sketch two interfaces that really differ, write one real caller of each, and keep the one whose caller reads simpler.

**Change it:**

1. Have tests at the interface that stays, passing on the old code, before you move anything.
2. Move without changing behaviour, in a pull request of its own. A bug found on the way gets another.
3. Delete a test of the insides only when a test of the interface covers its case, and name that one in the pull request.
4. A shape kept on purpose, though it looks wrong, gets its reason in a comment, so that the next person doesn't "fix" it.

_"Split, join or reshape modules" is adapted from `codebase-design` and `improve-codebase-architecture` in [mattpocock/skills](https://github.com/mattpocock/skills) (MIT, © 2026 Matt Pocock)._
