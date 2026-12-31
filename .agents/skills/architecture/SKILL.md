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

`src/app/` joins the subjects, and `src/shared/` is for what no one subject owns: code that one subject uses stays with that subject. The clients are `src/cli/`, `src/mcp/`, the `ui/` folders, and the connected apps in `integrations/apps/`.

`test/architecture.test.ts` holds these boundaries, and its message says what to import instead. Move the code to satisfy it. Adding to its lists of exceptions, or raising a count in it, is a decision for the user.

## Build a capability

Before you start, read the nearest capability from its route to its clients. Check it against the rules below before you follow it: the code can be wrong.

1. **Shape.** Write what the API takes and answers once, as schemas in `domain/`, and derive the types from them. Give an id a type of its own.
2. **Rules.** Write each decision as a function in `domain/`, with its test. Pass it its values, and let the route read the clock and the store. What depends on a search or on a page's ancestors stays in the query: filtered after it is read, a list has wrong counts and pages.
3. **Storage.** Write the queries as "Store data" says, and connect them in `src/app/storage/store.ts`. A new table or column, or a new way to delete: load `risky-change` first. Then follow a new field everywhere its row is copied or compared: the export and the import, history and undo, the activity log and what it says, a copy, the trash, and what a visitor of a shared note gets. **What was logged before the field existed doesn't know it:** undoing such a change leaves the field's value as it is, and undoing a creation counts an edit of the field as a change made since. Test both on a row that has a value there, since on an empty one the loss doesn't show.
4. **Route.** Ask for the narrowest scope that fits. Load `security`: signed out, without the scope, and as another account are each refused, and tested. Something a person can undo gets its inverse in `src/modules/activity/storage/revert.ts`.
5. **Description.** The route is in `src/modules/docs/server/api/openapi.ts`, with everything it can refuse. What an agent has to know before it reads that goes in `/llms.txt` too (`src/modules/docs/server/api/llms.ts`).
6. **Every client.** Add the call to `src/client/client.ts`, then go through each client, and load its skill before you change it: load `client-pwa` for the web app, load `client-pad` for `pad`, load `client-mcp` for MCP, and load `client-apps` for a connected app. Each one has the capability, or its reason not to in `contracts/clients.toml`: read what that client does today before you write the reason. When a client uses the endpoint but not a new field of it, its text there says so. A field added to an answer is optional for every client. Asked for the API alone, write those reasons for every client, and list in your report what each one shows meanwhile.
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

- **This works only because transactions wait for each other here.** Where a constraint can hold the rule, such as a unique index, add it too.
- **Test it with something that waits between the check and the write.** Two requests at once can pass without the transaction.

And for each of these:

- **A migration only adds,** is right for the rows of every account, and is never edited once shipped.
- **Give every order a last column that never ties,** such as the id.
- **Say what a credential limited to some notes sees** of a new table, in `src/app/storage/limit.ts`.
- **Test with a real store** (`test/support.ts`), never a pretend one.

## Rules, costliest first

**Expect a field to be missing from the answer.** The server and its clients are updated apart, and the web app keeps answers offline. The type says that the field is there, so the compiler doesn't warn.

```tsx
// Wrong: "Invalid Date" for an answer from before the field existed
<td>{new Date(label.renamed_at).toLocaleDateString(locale)}</td>

// Right: says nothing it doesn't know
<td>{label.renamed_at ? new Date(label.renamed_at).toLocaleDateString(locale) : "–"}</td>
```

- **Work a thing out in one place, for every client.** It goes in the API's answer when it needs the data, else in `domain/`, under a name that each client imports. What a value can look like, such as a token or an id, is a rule too, even while only one client checks it.
- **Keep it simple to change later, without building for it.** A stored shape can grow without rewriting rows, and today's limits aren't baked into callers.
- **Refuse with a code and a rule, never a sentence of your own.** The codes are in `src/shared/domain/errors.ts`. What a refusal says beyond its code is a rule in `src/shared/domain/rules.ts`, so that a client can say it in another language.
- **Fail with a tagged error for what a caller can handle,** such as "not found". A broken database isn't one: let it through, and never answer it with an empty list.
- **Give every list a limit,** as a named constant, and say when it was cut. Load `performance` for a new query.
- **Keep the text of a note as it was written,** byte for byte.
- **Read how Effect does it in `repos/effect/`** (start at `LLMS.md`), not from memory: its major versions differ.

## Keep it portable

**Prefer what works in more places** over what ties us to one runtime, operating system, vendor or language. Take the first that does the job well: a standard (the language, a web API that browsers, Node.js, Bun and `workerd` share, SQL that more than one database reads, an open format), a `node:` module, a library that runs in all of them.

What only one has, such as `Bun.*`, is for when it is better in a way you can show. Keep it in one place, behind a function named after what we need, with a test of what that function promises. `test/portability.test.ts` fails until it is in its list, and says what does the same elsewhere.

**Operating systems too:** join paths with `node:path`, start a program with a list of arguments instead of a line for a shell, and don't count on upper and lower case to tell two files apart.

## Split, join or reshape modules

Aim for much behaviour behind a small interface, tested through that interface.

**Find out whether it is worth it.** Start where changes happen (`git log --since="3 months ago" --name-only --format= -- src | sort | uniq -c | sort -rn | head -30`): a big file that nobody changes can wait. Look for one change that edits many places, and a test that reaches past the interface. Imagine the module gone: if its complexity goes too, it only passed calls along, so inline it.

**Choose the shape:**

- **Size alone is no reason to split.** Split when each part has a name of its own, and a caller that needs only that part.
- **Make a part replaceable when there are two of it.** A test's stand-in counts when the real thing is out of our control: a bucket, the network, the clock. The database isn't.

**Change it:**

1. Have tests at the interface that stays, passing on the old code, before you move anything.
2. Move without changing behaviour, in a pull request of its own.
3. Delete a test of the insides only when a test of the interface covers its case, and name that one in the pull request.

_"Split, join or reshape modules" is adapted from `codebase-design` and `improve-codebase-architecture` in [mattpocock/skills](https://github.com/mattpocock/skills) (MIT, © 2026 Matt Pocock)._
