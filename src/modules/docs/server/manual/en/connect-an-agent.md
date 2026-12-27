---
title: Connect an AI agent
summary: Let Claude, ChatGPT, a coding agent or any program that speaks MCP read and write your notes.
---

**Claude or ChatGPT:** in its settings on the web, add a custom connector with your server's address followed by `/mcp`, such as `https://notes.example.com/mcp`. Leave the client id and secret empty. Your browser then asks what to allow.

Your server must be on the internet with HTTPS. It knows Claude's address already. For ChatGPT and others, the page that opens says the address isn't trusted yet and shows it. Copy it into <<ui:settings.redirects>>, in <<ui:accountNav.title>> › <<ui:accountNav.apps>>, and connect again. Trust only an address you recognise: it receives the sign-in.

**An agent on your computer** is set up with one command, in the advanced part.

<<ui:accountNav.apps>>, in <<ui:accountNav.title>>, lists what is connected. <<ui:settings.disconnect>> ends its access at once. What agents write shows in <<ui:shell.agents>>.

<!-- advanced -->

## An agent `pad` knows

[Install `pad`](install-pad.md), sign in with `pad login <your server>`, then run `pad agent add` with the agent's name: `claude-code`, `codex`, `opencode` or `antigravity`. It gives the agent a sign-in of its own, the MCP server and the instructions. Restart the agent afterwards.

An agent can read and save notes. To let it do more, set it up again and name what to add:

```sh
pad agent add codex --scope notes:delete:self --scope shares:write:self
```

- `notes:delete:self` moves notes to the trash, `shares:write:self` makes public links and `recurring:run:self` runs recurring notes.
- Name everything it should have each time: `pad agent add codex` alone goes back to reading and saving.
- `pad agent list` shows how each one is, and which to refresh after an update of `pad`.
- `pad agent remove codex` takes it all out and ends its access.

A file it changes that you had edited is copied first, with a name ending in `.bak-scratchpad`. When it can't change a file safely it says so, and tells you what to add by hand.

`pad` run by Claude Code or Codex uses the agent's sign-in, not yours. To use yours there, write `env -u PAD_AGENT pad`, then the command.

## Any other program

Most take a configuration like one of these. Over HTTP, for a program that can open your browser to sign in:

```json
{
  "mcpServers": {
    "scratchpad": {
      "type": "http",
      "url": "https://notes.example.com/mcp"
    }
  }
}
```

Or by running `pad` on your computer, after `pad login`:

```json
{
  "mcpServers": {
    "scratchpad": {
      "command": "/full/path/to/pad",
      "args": ["mcp"]
    }
  }
}
```

This one uses your own sign-in, so the program can do everything your `pad` can. Let it ask you before it deletes or shares.

## An app that reads only some notes

A site or an app that only reads can be limited to one tag, such as `status:published`. Type the tag when you allow the app, or when you make an access token for it in <<ui:accountNav.title>> › <<ui:accountNav.tokens>>. It then sees the notes with that tag and the files they show. Take the tag off a note and it is gone for the app at once.

It can't read a note's history. The text it reads is whole, so a link in it still shows the title of a note the app can't open.

## A rule to start with

Put this in the instructions of any agent you connect:

```text
Before writing a component's block, read its rules, fields and examples
```
