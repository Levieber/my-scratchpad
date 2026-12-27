---
title: Update your server
summary: Move your server to a newer version, and go back if something is wrong.
---

## Before

1. Read what changed in the [releases](https://github.com/Levieber/my-scratchpad/releases), from your version to the new one. Yours is in **Settings › About**. Look for **BREAKING CHANGES**.
2. Make a copy of everyone's notes: **Back up now** in **Account & access › Data & backups**, or [a copy of the database](backups.md) when there is no bucket. A newer version may change how notes are stored, and an older one can't always read them after that.

## Update

Run the lines for how you installed it.

On your computer, with `pad serve`: stop the server, then

```sh
pad update
pad serve
```

With the `compose.yaml` of [Install your own server](install-a-server.md), in its folder:

```sh
git -C my-scratchpad pull
docker compose up -d --build
```

With Docker alone, in the folder of the code:

```sh
git pull
docker build -t scratchpad .
docker rm -f scratchpad
docker run -d --name scratchpad --restart unless-stopped -p 127.0.0.1:7777:7777 -v scratchpad:/data scratchpad
```

Your notes are in the volume, which stays.

Without Docker, in the folder of the code:

```sh
git pull
bun install
sudo systemctl restart scratchpad
```

On Railway, choose **Sync fork** on your fork's page on GitHub. Railway then puts the new version on by itself.

The server brings the database up to date as it starts.

## Go back

Install the version from before in the same way: `git checkout v0.9.0` in place of `git pull`, or the older file of `pad` from its release. On Railway, redeploy the version from before in the list of deployments. To update again later, run `git checkout main` first. If notes don't open after that, put back the copy you made: see [Back up and restore](backups.md).

`pad` on your computer and the server don't have to be the same version.
