# Scratchpad

**Notes you and your AI agents keep together, on a server of your own.**

Write a plan on your laptop, tick it off on your phone, and let Claude, ChatGPT or Codex read and update the same notes. You see every change they make, and undo any of them in a click.

[Get started](#get-started) · [Connect an agent](#connect-your-agents) · [Documentation](#documentation) · [Contributing](CONTRIBUTING.md)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/app-dark.png">
  <img src="docs/images/app.png" alt="An open page with its checklist and a list of the tasks in progress, their due dates highlighted, one of them written by an agent. Beside it, the sidebar with the pages as a tree">
</picture>

## Your agents write, you decide

Tell an agent something once, and every agent you connect can look it up. Ask for a plan, and follow it as the agent ticks off its tasks.

- **See what changed.** The Agents page shows what each agent did, session by session. Mark it reviewed, or revert it.
- **Go back any time.** Every version of a note is kept, with who wrote it, to compare or restore.
- **You choose what each one may do.** Every agent has its own sign-in. The coding agents you set up with `pad` can't delete a note or share it publicly unless you allow it.

| What an agent changed                                                                                                                                                | Every version of a note                                                                                                                  |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| <img src="docs/images/agents.png" alt="The Agents page: a session of Claude's, open to the diff of a note it edited, with buttons to mark it reviewed or revert it"> | <img src="docs/images/history.png" alt="A note's versions, each with who wrote it, beside the diff of an agent's change to a checklist"> |

## From a quick note to a whole project

- **Pages and links.** Put notes under other notes, and link them with `[[Title]]`. Each note lists the ones that link to it.
- **Properties.** Give a note a due date, a status or an amount, then search by it: `#due<today`, `#status:doing`.
- **Views.** See any search as a list, grid, table or board, save it, and show it inside a note.
- **Templates.** Start from a note you prepared, or have it made for you every week or month.
- **Totals and charts.** Add up a trip's expenses or a reading list, right in the note.

| A search as a board                                                                                                                  | Pages under pages                                                                                                |
| ------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| <img src="docs/images/board.png" alt="Launch tasks in columns by status, each card showing its due date, in red when it has passed"> | <img src="docs/images/pages.png" alt="The notes as a tree of pages, a launch plan open onto the pages under it"> |

## Photos and files, right in the note

Paste a screenshot, drop a PDF, or share a photo from another app on Android. Pictures show in the note, PDFs open in your browser, and an upload that is cut off carries on where it stopped.

<img src="docs/images/files.png" alt="A note about a weekend in Lisbon, with a picture of a tram, a PDF card to preview or download, and a checklist">

## On your phone, and offline

Install it from the browser, on a phone or a computer. With no connection you can still read the notes you opened before and keep writing: it all syncs when you're back. To show someone a note, send a link: they read it without an account, until you end it.

| A note                                                                                                      | An agent's changes                                                                                      | Shared by link                                                                                             |
| ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| <img src="docs/images/phone.png" width="250" alt="A note open on a phone, with its checklist and subpages"> | <img src="docs/images/agents-phone.png" width="250" alt="An agent's session on a phone, with its diff"> | <img src="docs/images/shared.png" width="250" alt="A shared note, as someone without an account reads it"> |

## Yours to keep

- **On your server.** One program and one SQLite database. Run it at home, on a server, or on Railway.
- **Easy to leave.** Notes are Markdown, and everything exports to one file: notes, history, views and files.
- **Room for others.** Invite people to accounts of their own. Nobody sees another account's notes in the app, admins included.
- **In your language.** English and Brazilian Portuguese, in light and dark.

## Get started

You need [Docker](https://docs.docker.com/get-started/get-docker/). To run it without Docker, see [installing your own server](src/modules/docs/server/manual/en/install-a-server.md).

```sh
git clone https://github.com/Levieber/my-scratchpad && cd my-scratchpad
docker build -t scratchpad .
docker run -d --name scratchpad -p 127.0.0.1:7777:7777 -v scratchpad:/data scratchpad
docker logs scratchpad      # shows the setup token
```

Open <http://localhost:7777>, enter the setup token and choose a username and password. A few starter notes show you around.

To use it from your phone, or with Claude and ChatGPT on the web, [put it on a server](src/modules/docs/server/manual/en/install-a-server.md#on-a-server-with-https) with HTTPS. Photos and files, and automatic backups, also need [a storage bucket](src/modules/docs/server/manual/en/files-and-backups-bucket.md).

### Connect your agents

**Claude or ChatGPT:** on a server that [answers remote agents](src/modules/docs/server/manual/en/install-a-server.md#on-a-server-with-https), add a custom connector with its address followed by `/mcp`, such as `https://notes.example.com/mcp`. ChatGPT needs [its address trusted first](src/modules/docs/server/manual/en/connect-an-agent.md).

**Claude Code, Codex, OpenCode or Antigravity:** [install `pad`](src/modules/docs/server/manual/en/install-pad.md), the command-line app, then:

```sh
pad login https://notes.example.com   # your server; approve it in the browser
pad agent add claude-code             # or codex, opencode, antigravity
```

**Anything else** that speaks MCP or HTTP: your server describes its API at `/llms.txt` and `/openapi.json`.

### Use it from the terminal

```sh
pad add "idea: a map of quiet cafés" --tag ideas
pad ls '#ideas'
pad files add photo.jpg --note <id>
```

`pad --help` lists every command. There is also a [Raycast extension](integrations/apps/raycast/README.md), which you [install from source](integrations/apps/raycast/README.md#from-the-source).

## Documentation

How to use the app is in the app itself, under **Docs**. These are for whoever runs a server or connects to one:

- [Install your own server](src/modules/docs/server/manual/en/install-a-server.md): on your computer, a server, or Railway and Cloudflare. Then [update it](src/modules/docs/server/manual/en/update-a-server.md).
- [Back up and restore](src/modules/docs/server/manual/en/backups.md), with [a bucket](src/modules/docs/server/manual/en/files-and-backups-bucket.md) for files and automatic backups.
- [Install and update `pad`](src/modules/docs/server/manual/en/install-pad.md), [connect an agent](src/modules/docs/server/manual/en/connect-an-agent.md) and [make a token for a script](src/modules/docs/server/manual/en/access-tokens.md).
- [The export format](contracts/export-format.md): what is in a file of your notes.
- [Clients](contracts/clients.toml): what the app, `pad`, MCP and Raycast can each do.

## Contributing

Bug reports, ideas and pull requests are welcome: [CONTRIBUTING.md](CONTRIBUTING.md) has the setup and how the code is organized.

Released under the [MIT License](LICENSE).
