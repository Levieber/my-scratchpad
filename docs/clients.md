# How the clients work

The PWA (`src/app/ui/` and each module's `ui/`), `pad` (`src/cli/`), MCP (`src/mcp/`) and the connected apps (`integrations/apps/`) all call the HTTP API, and share its logic in `src/modules/*/domain/` and `src/shared/`.

What each one can do, and why one can't, is in [contracts/clients.toml](../contracts/clients.toml). What sets each option of a view is in [contracts/view-options.toml](../contracts/view-options.toml). This page has the differences in how they behave, which someone would otherwise "fix".

## Notes and views

- **Dates such as `today`** are read in the client's time zone: the device's, `--tz` in `pad`, or `tz` in MCP, which is UTC without one. A block's own `tz` comes first, for visitors too.
- **`If-Match` guards an edit in every client,** since another may have changed the note. The PWA leaves it out of a delete: one made offline should still reach the trash later, instead of being refused.
- **Tags:** `pad set --add-tag` changes one, while MCP sends the whole list.
- **A page marked `kind:records`** hides what is under it from everyday lists and counts. A search with words, a tag, an author or `in:` finds it, and totals and the export always have it.
- **A saved view's layout:** the PWA's picker changes it for that device alone, while `pad` and MCP change the view. Clearing it gives the choice back to each device.
- **Options are merged,** as JSON Merge Patch does (RFC 7396), but for a `groupBy` with `by`, which is replaced whole: the fields of one shape mean nothing in another.
- **Links by id:** the PWA's picker and MCP write `[[id|Title]]`, which outlives a rename. `pad` saves the text as it was typed.
- **A long note:** `scratchpad_get` answers its sections in place of its text and cuts a part that is too long, since an agent pays for all it reads. `pad show` prints whole what it is asked for, since a script would take a cut text for all of it.
- **Components:** `scratchpad_components` without a name answers only what each is for, so that an agent's context isn't filled with fields it won't use.

## History

- **Restoring a version** brings back the title, the body and the tags, and leaves the note under the page it is in now.
- **A session** is what one author wrote through one client, program and model without a long pause. `pad` and MCP group only the entries they fetched. The PWA fetches the whole session first, since it can undo it.

## Shares

The PWA, `pad` and MCP offer both kinds of address ([http.md](http.md#links-that-carry-a-secret)). Raycast doesn't ask, so its links are private.

## Errors and waiting

- **Every client stops waiting for a slow answer,** the PWA and Raycast soonest, since a person is looking at them. For a change, each then says that it may have been made all the same. The PWA doesn't undo it on the screen, and sends edits to notes again by itself.
- **Raycast sends nothing again by itself,** since a second create would make a second note. It says that nothing was saved only when it never reached the server, or the server said so. A proxy's failure isn't the server's word. An edit is read again instead, since a note that holds it was saved.
- **A failure of the server's (`5xx`) shows its request's id** in every client, which finds it in [the log](deployment.md#logs--builds). `pad` and MCP show it on a refusal too.
- **`pad` and MCP say everything that is wrong,** for a script or an agent to correct: every field, and the place in a formula. The PWA words the first one, in the person's language. `test/mistakes.ts` has what each client tells of the same mistakes.
- **Languages:** the PWA is in English and Portuguese, and everything else in English.

## What `pad` prints

A script reads it as much as a person does, so where each thing goes is a promise.

- **Stdout has only what the next command reads:** the notes of a list, or the id, the link or the token of what was made.
- **Stderr has everything said about it:** a warning, a count, what else changed, and the `(no notes)` of a list that found nothing. A list prints nothing on stdout then, since a script would take those words for a note.
- **`--json` is one document on stdout,** the empty list included. What is said about an answer is a field of it, or left out. An error is JSON on stderr.
- **The exit status is 1 when anything asked for didn't happen,** output that couldn't be written included. Finding nothing is an answer, so it is 0. `pad status` asks whether the server answers, so one that doesn't is 1.
- **Several ids are each tried,** in order: what worked is on stdout, and each failure on stderr with its id. Only what would refuse each of the others too stops it, such as a server that is gone or a sign-in that may not do this, and it says how many are left. `pad trash purge` is the exception: it can't be undone, so it looks for every name first and deletes nothing when one is missing. With `--json`, one id has the object it always had and several have a list of them, so that a script for one goes on working (`doEach` in `src/cli/root.ts`).
- **A list that was cut says so on stderr,** with how many there are and the flag that shows them.
- **A refused sign-in names the command that makes another,** `pad login` or `pad agent add`, or `PAD_TOKEN` when that is what was refused: a new sign-in isn't used while it is set. The API can't say this, since it doesn't know who asks.
- **Output that can't be written doesn't stop a command,** which would leave a change half done. It goes on, and ends with one line on stderr. When the reader left (`| head -1`), that isn't an error, and nothing is said.
- **A note's control characters are marks on a terminal** (`^[`), since a terminal obeys them and someone else may have written them. Through a pipe the text is as it was saved.
- **A file it saves replaces the old one only when whole** (`src/cli/save-file.ts`), so a disk that fills half way leaves the good one. That takes a folder it can write in, not only the file.

**`pad api` is the exception to some of these,** since it shows what the API answers and not what a command makes of it. It follows `gh api`, but for an error, which goes to stderr as everywhere in `pad`.

- Its stdout is the body as it came, whatever its type, with or without `--json`, which only makes an error JSON.
- It asks nothing before a delete, as the request names what goes.
- The sign-in goes to its server alone: it takes a path and never an address, follows no redirect, and refuses a header that would replace the sign-in, who writes or the site (`src/cli/api-request.ts`).

`src/cli/output.ts` writes to stdout in place of Bun's `console.log`, which drops a failed write without a word.

## Agents

`pad agent add <name>` connects a coding agent on someone's computer: a sign-in, the MCP server, a skill, a block of instructions and, where the agent has such a list, what it may do without asking. Each agent is a file in `integrations/agents/adapters/`, over what they share in `integrations/agents/setup/`. It works from an installed `pad`, with no checkout. Using it is in the app's documentation, `src/modules/docs/server/manual/en/connect-an-agent.md`.

**Each agent has a sign-in of its own, and can't widen it:**

- It is a file that only the person can read, named by `pad mcp --agent <name>` or `PAD_AGENT`. The secret is never in the agent's own configuration, in an argument or in the environment.
- By default it reads and saves notes, and can't delete, share, export or manage sign-ins (`AGENT_SCOPES` in `src/modules/access/domain/oauth.ts`). The person widens it with `--scope`, which replaces what it had. An agent connected before a default was added gets a `403` for it until it is set up again.
- `pad agent add` and `remove`, `pad login` and `logout` refuse to run as an agent.

**An agent's `pad` never falls back to acting as the person.** It ignores `PAD_TOKEN`, `PAD_TOKEN_FILE`, `PAD_AUTHOR` and the person's sign-in, and fails when its own file is missing. It refuses to run when `PAD_URL` names another server, so that nothing meant for one reaches the other. `pad mcp` inherits that variable from whatever shell started it, so there it is only ignored. `--token-file` keeps a program without an adapter apart in the same way.

**What it changes in someone's files:**

- A file is copied beside itself before the first change, and put back whole when the agent is removed, if nothing else changed it.
- It owns its own entries, such as the MCP server named `scratchpad`, and replaces them. Everything else is merged: permissions one by one, and instructions between two markers.
- It refuses what it can't edit safely, such as JSON with comments or a table that is already in Codex's TOML, and says what to write by hand. It never replaces a `scratchpad` skill that the person wrote.
- Claude Code's MCP server is changed through its own command, so it has no copy.

**The skill says how to reach the scratchpad and what is safe.** What a feature does is a page that the agent looks up, so that it can't go out of date on someone's computer.

**Who a local MCP server writes as** is the agent whose sign-in it uses. Without one of those, it is `PAD_AUTHOR`, then the name that the program gives itself (`src/mcp/author.ts`).

### Remote MCP

Claude and ChatGPT on the web can't start a program, so they connect to `/mcp` (`src/mcp/http.ts`). It runs in the API's process and on its address, and **holds no credential of its own**: it passes on the token that the person approved, so the API judges each call. It takes only a token from that sign-in, never a personal access token, and asks for nothing that imports, exports or reads backups.

To try it on your computer:

```sh
bun src/services.ts                      # the API and /mcp
bunx @modelcontextprotocol/inspector     # "Streamable HTTP", at http://127.0.0.1:7777/mcp
```

A program on the internet needs HTTPS and an address that is trusted ([http.md](http.md#signing-apps-in-with-oauth)).

## Connected apps

An app such as Raycast acts as the person, not as an agent: its notes are by `human`. It does a part of what the app does and opens the PWA for the rest.

- It has its own `package.json` and lockfile, and imports only what `test/architecture.test.ts` lets it from `src/`: types, error codes and signing in.
- It asks only for the scopes it uses, and of those only what the server's metadata lists, since the server refuses the whole sign-in over one it doesn't know. On a `403` it says which is missing, offers to sign in again and keeps what was typed; the old sign-in lasts until the new one is approved. On a `401` it renews once ([http.md](http.md#401-and-403)).
- It is updated apart from the server, which is released first. A route the server lacks asks for an update, in that command alone, and a value it doesn't know is shown plainly.
- An address with a scheme of its own, such as `raycast://`, has to be trusted by the person or by the server's settings before anyone can sign in.

Raycast's is in `integrations/apps/raycast/`, with how to run it in its README. It is in US English alone, since Raycast has no translations, and its `ray` command needs Node.js, the one exception to Bun here. Its screens are tested in a page that stands in for Raycast (`test/e2e/raycast-host.tsx`), which shows what the extension asks Raycast for, never what Raycast then does.
