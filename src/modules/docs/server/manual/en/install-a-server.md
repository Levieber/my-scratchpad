---
title: Install your own server
summary: Run Scratchpad on your computer, or on a server you reach from your phone, with your notes on a disk of yours.
---

Scratchpad is one program and one database file. Choose where it runs:

- **On your computer:** for you alone, while that computer is on.
- **On a server with HTTPS:** from your phone and other computers, and for other people.
- **On [Railway and Cloudflare](railway-and-cloudflare.md):** the same, without a server to look after.

## On your computer

1. Download `pad` for your system from the [latest release](https://github.com/Levieber/my-scratchpad/releases/latest) and [put it on your `PATH`](https://github.com/Levieber/my-scratchpad/blob/main/docs/releases.md#installing-pad).
2. Start the server, and leave the terminal open:

```sh
pad serve
```

3. It prints a line with `First-run setup token`. Open `http://127.0.0.1:7777`, enter that token and choose a username and a password.

Your notes are in `.local/share/scratchpad/pad.db`, in your home folder. Ctrl+C stops the server, and `pad serve` starts it again with the same notes.

## On your computer, with Docker

You need [Docker](https://docs.docker.com/get-started/get-docker/) and Git. This keeps running when the terminal closes:

```sh
git clone https://github.com/Levieber/my-scratchpad && cd my-scratchpad
docker build -t scratchpad .
docker run -d --name scratchpad --restart unless-stopped -p 127.0.0.1:7777:7777 -v scratchpad:/data scratchpad
docker logs scratchpad
```

The last command shows the setup token for `http://127.0.0.1:7777`. Your notes are in the Docker volume `scratchpad`.

## On a server with HTTPS

You need a server with Docker and Git, and a domain name that points to it, such as `notes.example.com`. Ports 80 and 443 must be open. [Caddy](https://caddyserver.com) answers on them, and gets and renews the certificate.

1. Make a folder for it, with the code inside:

```sh
mkdir scratchpad && cd scratchpad
git clone https://github.com/Levieber/my-scratchpad
```

2. In that folder, save this as `compose.yaml`, with your domain name:

```yaml
services:
  scratchpad:
    build: ./my-scratchpad
    command: /app/pad-services
    restart: unless-stopped
    env_file: scratchpad.env
    volumes:
      - notes:/data
  https:
    image: caddy:2
    command: caddy reverse-proxy --from notes.example.com --to scratchpad:7777
    restart: unless-stopped
    ports:
      - "80:80"
      - "443:443"
    volumes:
      - certificates:/data
volumes:
  notes:
  certificates:
```

3. Save this beside it as `scratchpad.env`. Links you share start with this address:

```sh
PAD_PUBLIC_URL=https://notes.example.com
```

4. Start both, and read the setup token:

```sh
docker compose up -d --build
docker compose logs scratchpad
```

5. Open your address, enter the token and choose a username and a password.

Don't open port 7777 to the internet. Passwords would cross it unprotected, and the browser refuses to stay signed in without HTTPS.

This also answers Claude and ChatGPT, at your address followed by `/mcp`.

## On a server, without Docker

You need [Bun](https://bun.sh), Git, and a proxy with HTTPS of your own in front, such as Caddy or nginx.

1. As the user who will run it, get the code:

```sh
git clone https://github.com/Levieber/my-scratchpad && cd my-scratchpad
bun install
```

2. Save this as `/etc/systemd/system/scratchpad.service`, with your user, folders and address:

```ini
[Unit]
Description=Scratchpad
After=network-online.target
Wants=network-online.target

[Service]
User=ana
WorkingDirectory=/home/ana/my-scratchpad
ExecStart=/bin/sh /home/ana/my-scratchpad/scripts/start.sh services
Environment=PATH=/home/ana/.bun/bin:/usr/bin:/bin
Environment=PAD_PUBLIC_URL=https://notes.example.com
Restart=on-failure

[Install]
WantedBy=multi-user.target
```

3. Start it, and read the setup token:

```sh
sudo systemctl enable --now scratchpad
journalctl -u scratchpad
```

4. Point your proxy at `http://127.0.0.1:7777`.

Each start builds the program first, which needs the folder to be writable. If it can't, the server still runs, with more memory.

## Behind Cloudflare

Set `PAD_TRUST_CF_PROXY=1` when all traffic comes through Cloudflare, so limits on failed sign-ins count each visitor apart. Leave it out otherwise: anyone could then pretend to be another visitor.

## Next

- [Give it a bucket](files-and-backups-bucket.md), for photos, files and automatic backups.
- [Learn how to back up and restore](backups.md) before you need it.
- Invite people in **Account & access › Invites**.
- Connect the terminal and coding agents: `pad login https://notes.example.com`.
- See [every setting](https://github.com/Levieber/my-scratchpad/blob/main/docs/deployment.md#configuration).
