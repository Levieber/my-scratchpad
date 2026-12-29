---
title: Every setting
summary: What you can set on the server, on its bucket, in `pad` and when you deploy, with each default.
---

Settings are environment variables. None is required to run a server, except where it says so. One that is empty counts as left out, and a wrong port, address, size or time zone stops the program, which says why.

- **With `pad serve`:** set them in the same terminal, as in `PAD_PORT=8080 pad serve`.
- **With Docker or systemd:** put them in `scratchpad.env`, or in an `Environment=` line, as in [Install your own server](install-a-server.md). Then restart the server.

## The server

- `PAD_PORT`: The port the server listens on. Without it, `PORT` is used, which platforms such as Railway set. Default: `7777`.
- `PAD_HOST`: The address the server listens on. The default answers this computer alone. `0.0.0.0` answers the whole network, and is what the Docker image uses, and any platform that sets `PORT`. Default: `127.0.0.1`.
- `PAD_DB`: The database's file. In the Docker image it is `/data/pad.db`. Write the path whole: `~` isn't understood here. Default: `~/.local/share/scratchpad/pad.db`.
- `PAD_PUBLIC_URL`: The address people open the server at, with no path. Links you share start with it, and apps such as Claude sign in at it, so set it on any server they reach from outside. Railway's own address for the server is used without it. With neither, links start with the address each request came to, and apps can't connect from outside.
- `PAD_SETUP_TOKEN`: The token that the first person to open the server types. Without it, the server makes one and shows it once in its log. Keep it secret.
- `PAD_TRUST_CF_PROXY`: `1` when all traffic comes through Cloudflare, so that limits on failed sign-ins count each visitor apart. Leave it out otherwise: anyone could then pretend to be another visitor. Default: `0`.
- `PAD_OAUTH_REDIRECTS`: The addresses an app may send you back to after you approve it, exact and separated by commas. The default is Claude's. Yours replace them, so keep Claude's in the list if you use it. Apps on this computer are always allowed. Default: `https://claude.ai/api/mcp/auth_callback,https://claude.com/api/mcp/auth_callback`.
- `PAD_TZ`: The time zone a recurring note's day is in when the note names none, such as `America/Sao_Paulo`. Default: `UTC`.
- `PAD_MAX_FILE_BYTES`: The largest file someone may send, in bytes, an image before it is converted. Default: `10485760` (10 MB).
- `PAD_FILE_QUOTA_BYTES`: The room each account has for its files, in bytes, counting images once converted. Default: `1073741824` (1 GB).
- `PAD_MAX_IMPORT_BYTES`: The largest import, in bytes, not counting files. Default: `67108864` (64 MB).

## The bucket for backups and files

[A bucket for files and backups](files-and-backups-bucket.md) says how to set one up.

- `PAD_BACKUP_BUCKET`: The bucket's name in S3. Without it there are no backups, and notes can't have files unless `PAD_FILE_BUCKET` is set. With it, the address and both keys below are required.
- `PAD_BACKUP_ENDPOINT`: The address of the provider's S3 service.
- `PAD_BACKUP_ACCESS_KEY_ID`: The key's id.
- `PAD_BACKUP_SECRET_ACCESS_KEY`: The key's secret. Keep it secret.
- `PAD_BACKUP_REGION`: The bucket's region, for providers that ask for one. Default: `auto`.
- `PAD_BACKUP_URL_STYLE`: `path` for a provider that doesn't give each bucket an address of its own, as VersityGW. Default: `virtual`.
- `PAD_REPLACES_SERVER`: The id of the server that this one replaces, to take its bucket over. The log gives it when the server stops because the bucket is another's.
- `PAD_FILE_BUCKET`: A second bucket, for files alone. Without it, files go in the one for backups. It takes nothing from the settings above, so it needs its own address and keys.
- `PAD_FILE_ENDPOINT`: The address of its provider's S3 service.
- `PAD_FILE_ACCESS_KEY_ID`: Its key's id.
- `PAD_FILE_SECRET_ACCESS_KEY`: Its key's secret. Keep it secret.
- `PAD_FILE_REGION`: Its region. Default: `auto`.
- `PAD_FILE_URL_STYLE`: `path` or `virtual`, as for the first. Default: `virtual`.

## `pad`, and agents that use it

You rarely need these: `pad login` and `pad agent add` keep what they need. `pad` never reads a `.env` file from the folder it runs in, which may be anyone's.

- `PAD_URL`: The server to use, in place of the one `pad login` saved. Without either, it is the one on this computer.
- `PAD_TOKEN`: An access token, in place of the sign-in that `pad login` saved. Keep it secret.
- `PAD_TOKEN_FILE`: A file with a sign-in, in place of the one `pad login` writes. `PAD_TOKEN` is then ignored, and a `PAD_URL` of another server is refused.
- `PAD_AGENT`: The agent whose own sign-in is used, made by `pad agent add`. It never uses yours: `PAD_TOKEN` and `PAD_TOKEN_FILE` are ignored, and a `PAD_URL` of another server is refused.
- `PAD_AUTHOR`: Who changes are recorded as, when the sign-in doesn't say. Without it, `pad` records them as yours (`human`), and `pad mcp` uses the name the agent's program gives itself.
- `PAD_MODEL`: The AI model that runs `pad`, recorded with its changes. `--model` says it for one command.
- `PAD_NO_UPDATE_CHECK`: `1` stops `pad` from looking for a new version every few hours. Default: `0`.

## Deploying to Railway and Cloudflare

These are for the commands in [Railway and Cloudflare](railway-and-cloudflare.md), in the terminal that runs them. `PAD_OAUTH_REDIRECTS` and `PAD_SETUP_TOKEN` set there are passed on to the server.

- `RAILWAY_API_TOKEN`: A Railway token for the workspace or the project. Keep it secret.
- `CLOUDFLARE_API_TOKEN`: A Cloudflare token for that domain alone. Keep it secret.
- `CLOUDFLARE_ACCOUNT_ID`: The Cloudflare account that has the domain.
- `SCRATCHPAD_DOMAIN`: The server's address, such as `notes.example.com`. It is required.
- `SCRATCHPAD_CF_ZONE`: The domain in Cloudflare, such as `example.com`, when the server's address isn't the domain itself.
- `SCRATCHPAD_RAILWAY_REPO`: The GitHub repository that Railway builds: your fork. Default: `Levieber/my-scratchpad`.
- `SCRATCHPAD_RAILWAY_BRANCH`: Its branch. Each push to it puts a new version on. Default: `main`.
- `SCRATCHPAD_RAILWAY_VOLUME_ID`: The id of a disk that is already attached to the `web` service at `/data`, so that no other is made. The deploy only looks it up and doesn't attach it: with a disk that isn't attached, notes are lost at the next deploy.
- `SCRATCHPAD_RAILWAY_VOLUME_REGION`: The Railway region where a new disk is made. Default: `us-east4-eqdc4a`.
- `SCRATCHPAD_RAILWAY_BUCKET_REGION`: The Railway region where the bucket is made. Default: `iad`.
- `SCRATCHPAD_ORIGIN_CNAME`: Where the address points, only for a first time that stops because Railway hasn't said it yet.
