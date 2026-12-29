# Architecture

The decisions that the code alone doesn't explain, and that someone would otherwise "fix". Everything outside the PWA is written with Effect ([effect.md](effect.md)).

## Where code goes

**The HTTP API is the only way in.** Every client calls the same endpoints, so none has a power that the others lack.

**Code is grouped by subject, then by where it runs.** `src/modules/<subject>/` has what one subject needs, and the names of its folders say what may import them (`test/architecture.test.ts` holds it):

| Folder     | Holds                                                                                          |
| ---------- | ---------------------------------------------------------------------------------------------- |
| `domain/`  | Pure functions, for the server and every client                                                |
| `storage/` | The queries, which know nothing about HTTP                                                     |
| `server/`  | The routes. No client imports this or `storage/`                                               |
| `ui/`      | The PWA's part: its `components/`, its `hooks/`, and `helpers/` for browser code outside React |

- **`src/app/`** joins the modules: the server, the store, the migrations, and the page with its addresses.
- **`src/shared/`** has what no one subject owns. Modules build on it, and it doesn't import them back. The few exceptions are listed in the test, each with its reason.
- **`integrations/`** has what plugs into another program: `integrations/apps/` for connected apps and `integrations/agents/` for setting a coding agent up. Only `pad` imports from it, since the server's image is built from `src/` alone.
- **`blocks`** are the `pad-…` components inside a note, under a name that doesn't read as React's.

**A decision is a plain function** in `domain/`, which takes values and returns values. The route reads the clock, the store and the request around it. A rule that needs a search or a page's ancestors stays in SQL, in `storage/`: there are no repositories in between.

**A route's method is declared once,** with `operation()`. The check of the request, the type of the answer, the API's description and the clients' types come from it, so they can't disagree. Some are still described by hand. The architecture test counts them, and the count only goes down.

## Errors

**Every error is a code and a message in English.** The codes are in `src/shared/domain/errors.ts`. When the message says more than the code, it comes from a rule in `src/shared/domain/rules.ts`, sent with its values, so that a client can say it in another language. A rule that someone using the app can break has to be translated, or it doesn't compile.

**The app's controls shouldn't let a mistake through.** An error there that needs a technical explanation is a control to fix, not a text to translate. What someone writes by hand, such as a formula or a block, is the advanced way: its errors are in English, with every detail.

**A mistake in a text is told, never refused.** A block with a wrong field, a schedule or a search that can't be read is saved or answered all the same, with a list of what is wrong (`src/shared/domain/problems.ts`). Every answer with one note has it, so no way of saving is silent. `test/mistakes.ts` has what people and agents get wrong, and what each client says of it.

**In the PWA, each kind of failure has one place:**

- A crash while drawing goes to a page that offers to reload, and keeps what was typed.
- A read that failed says so where its content would be. An action says so in the screen that asked, or in a toast.
- Being offline or signed out is a state, and never an error.
- A refusal without one of our codes comes from a proxy, so it is worded from its status alone. A browser's exception is never quoted.
- Everything is logged through `src/shared/ui/helpers/error-log.ts`, without messages, since one can quote a note.

## Notes

**The text of a note is kept byte for byte.** Saving never rewrites Markdown. What we add to the language shows as plain text or code where it isn't known. HTML is escaped, and an image from another site is a link, since loading it would tell that site who is reading.

**The app serves its own documentation,** from `src/modules/docs/server/manual/`, a file for each page and language. What the code knows is filled in and never typed. The pages about running a server have nothing to fill in, so that whoever has no server yet can read them on GitHub.

**A new account has ordinary notes to try things in** (`src/modules/docs/server/starter/`). Adding them again makes only the missing ones. The checklist beside them ticks itself from what the person writes, in the same transaction, and never from what an agent does. It isn't read from the activity log, which joins quick edits and forgets a note deleted for good.

## Security and access

- **Every query is limited to its owner's account,** and so are the caches, the export, the backups and the links. An admin is no exception.
- **A share link is the whole credential:** a long random token, with nothing else to check ([http.md](http.md#links-that-carry-a-secret)).
- **The browser's session** is in a cookie that no script can read, stored as a hash. A second cookie holds no secret. It lets the page show the sign-in at once, and start over when another account signs in.

**A limited credential reads only the notes with one tag.** A scope says what kind of data it uses, and the limit says which notes. One place holds it, `src/app/storage/limit.ts`: each statement starts with stand-ins that take the place of the tables, so no query needs to know, and a write fails. A new table goes in one of its lists. What shares a scope with notes and isn't one, such as history, is refused in its route before anything is looked up.

## Storage and migrations

**SQLite has everything but bytes,** and files and backups are in a bucket ([storage.md](storage.md)).

**Migrations only add,** in `src/app/storage/migrations.ts`. All run in one transaction when the server starts. One that has shipped is never edited, renamed or moved, since servers have already run it, and the version before must still work on the new database.

**A delete is a mark.** Reads leave out what is marked, and only emptying the trash or its clean-up removes a row.

**Edits check the version they were based on.** `updated_at` is what `If-Match` compares ([http.md](http.md#conditional-requests-rfc-9110-13)). A check and its write are in one transaction. A client may choose a note's id, so that trying again can't make it twice.

**An id that is taken says only that a note has it.** The PWA writes over that note only when it holds what an unanswered create sent. Otherwise it saves the new one under another id.

### History and undoing

Each edit writes a version in the same transaction. Quick edits by one author through one program are one version, except an edit that goes back to an earlier one, so that restoring never loses the text it replaces. Undoing (`src/modules/activity/storage/revert.ts`) is an ordinary write, made only while the note is still as the change left it. A new kind of activity needs a way to undo it there.

## State in the PWA

- **Reads go through TanStack Query,** because it drops an answer that arrives after a newer one.
- **Edits to notes go only through a list kept on the device** (`src/modules/offline/ui/helpers/outbox.ts`), one for each account and tab. It sends them when it can, and joins them with what changed meanwhile.
- **Files, what another app shares and the last images shown** are kept on the device too, and go with the rest at sign-out.
- **The open note saves in the same step as the key pressed,** so closing the page loses nothing.
- **Small helpers of our own** take the place of libraries for routes, forms, long lists and shortcuts.
- **Pages that most visits never open** are chunks of their own where the bundler splits. `Bun.serve` doesn't split an HTML import, so the server sends them in one.
- **Languages:** one is chosen as the page loads. Texts are whole sentences in `src/shared/i18n/`, never put together from parts.

## MCP answers

`src/mcp/answers.ts` declares what each tool answers, and a tool that doesn't fit it doesn't compile. While running, an answer passes as it came. Checking it there would make an older `pad mcp` drop what a newer server adds, or tell an agent that a note it saved had failed.

## Tests and tools

**A test sits under `test/` where its code sits under `src/`.** Those that read the whole repository are at the top of `test/`, and those in `test/e2e/` use the app in a browser. `test/support.ts` starts a server or a store for one.

**What changes in many orders, and what reads a text, has a law too** (`law()` in `test/laws.ts`): a sentence that has to hold, tried against the real code with made-up cases. It says what is true in every state, on every step, and what is refused. The laws drive the real code, and not a separate model of it, which would be a second copy of the server's rules.

**Browser tests run in your Chrome.** Those where browsers differ run in Firefox and WebKit too:

```sh
bunx playwright-core install firefox      # once, or webkit
E2E_BROWSER=firefox bun run test:e2e
scripts/in-playwright-image.sh bun run test:e2e   # as CI does it: needs Docker, and no browser
```

A test that can't run in one says why. Playwright's WebKit isn't Safari: it has none of a Mac's or an iPhone's own parts, such as the photo picker, so those are tried on a device.

**`bun run lint` checks types too,** so there is no `tsc` to run. When a finding looks wrong, or changes after an update of Bun, compare it with the tool Bun took it from (`bunx --package typescript tsc --noEmit`, `bunx oxlint`). `mise.toml` has the tools of `bun run lint:iac` and `bun run lint:actions`.
