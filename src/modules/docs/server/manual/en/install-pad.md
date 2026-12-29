---
title: Install and update pad
summary: Get the command-line app, which reads and writes your notes from a terminal and connects agents to them.
---

`pad` is one file, with nothing else to install. It can also be [the server itself](install-a-server.md).

## Install it

1. Download the file for your system from the [latest release](https://github.com/Levieber/my-scratchpad/releases/latest):

| System                | File                  |
| --------------------- | --------------------- |
| Linux (x64)           | `pad-linux-x64`       |
| Linux (arm64)         | `pad-linux-arm64`     |
| macOS (Apple silicon) | `pad-macos-arm64`     |
| Windows (x64)         | `pad-windows-x64.exe` |

2. On Linux and macOS, put it in a folder of your `PATH`, with the name of your file:

```sh
mkdir -p ~/.local/bin
chmod +x pad-linux-x64
mv pad-linux-x64 ~/.local/bin/pad
pad --version
```

On Windows, rename it `pad.exe` and put it in a folder of your `PATH`.

If the terminal says it can't find `pad`, add `~/.local/bin` to your `PATH` and open a new one.

## The first time it runs

Windows and macOS warn about it, because the files don't have their paid certificates.

- **Windows** says it protected your PC. Choose **More info**, then **Run anyway**.
- **macOS** says it can't verify the developer. Open **System Settings › Privacy & Security** and choose **Open Anyway**.

To check that a file came from this project, use the [GitHub command line](https://cli.github.com) on the file you downloaded:

```sh
gh attestation verify pad-linux-x64 --repo Levieber/my-scratchpad --signer-workflow Levieber/my-scratchpad/.github/workflows/release.yml
```

## Use it with your server

Sign in once. Your browser opens to approve it:

```sh
pad login https://notes.example.com
pad add "Buy milk" --tag market
pad ls '#market'
```

`pad --help` lists every command, and `pad status` says which server it uses. Without a sign-in it uses the server on this computer. On a machine with no browser, sign in with [an access token](access-tokens.md).

`pad ls --ids` prints only the ids, for the commands that take several notes. Look at the list first, then move all of it to the trash:

```sh
pad ls '#old'
pad rm $(pad ls --ids '#old')
```

A long list is cut, and `pad` says how many notes there are and how to see them all.

## Update it

```sh
pad update
```

It checks that the new version came from this project before it replaces the old one. If anything is wrong it stops, and `pad` stays as it was.

`pad` looks for a new version every few hours and says when there is one. It never updates by itself. Set `PAD_NO_UPDATE_CHECK=1` to stop it from looking.

If coding agents use it, restart them after an update. `pad agent list` says which ones to refresh, with `pad agent add` and the agent's name.

To go back, download the file of an [earlier release](https://github.com/Levieber/my-scratchpad/releases) and put it in place of this one.
