---
title: Railway and Cloudflare
summary: Put your server on Railway with Cloudflare in front, from the files in the repository.
---

The repository describes all of it: the server, its disk and its bucket on Railway, and the address and protection on Cloudflare. One command makes them, and the same one changes them later. Both companies may charge you, so see their prices first.

You need [Bun](https://bun.sh), [Node.js](https://nodejs.org), Git, an account on [Railway](https://railway.com) and one on [Cloudflare](https://www.cloudflare.com), and a domain that Cloudflare manages.

## Set it up

1. Fork the [repository](https://github.com/Levieber/my-scratchpad) on GitHub, and let Railway read your fork.
2. Get the code of your fork:

```sh
git clone https://github.com/your-name/my-scratchpad && cd my-scratchpad
bun install --cwd .infra
```

3. Make a token on each side:
   - **Railway:** a token for your workspace.
   - **Cloudflare:** a token for your domain alone, with Zone: Read, Zone Settings: Edit, DNS: Edit, Firewall Services: Edit, Zone WAF: Edit and Cache Rules: Edit.
4. Say what is yours. Copy `.infra/.env.example` to `.infra/.env` (Git ignores it, and `bun --cwd .infra run` loads it on its own), or enter the values for this terminal alone. Each `read` waits for you to paste a token and press Enter, without showing it or keeping it in the terminal's history. The account id is on your domain's page in Cloudflare:

```sh
read -rs RAILWAY_API_TOKEN && export RAILWAY_API_TOKEN
read -rs CLOUDFLARE_API_TOKEN && export CLOUDFLARE_API_TOKEN
export CLOUDFLARE_ACCOUNT_ID=your-account-id
export SCRATCHPAD_DOMAIN=notes.example.com
export SCRATCHPAD_CF_ZONE=example.com
export SCRATCHPAD_RAILWAY_REPO=your-name/my-scratchpad
```

5. See what it would do, and read it. Rules you already have in that Cloudflare domain may be replaced:

```sh
bun --cwd .infra run plan
```

6. Do it:

```sh
bun --cwd .infra run deploy
```

7. In Railway, open the log of the `web` service and find the setup token. Open your address, enter the token and choose a username and a password.

Keep the `.infra/.alchemy` folder: it remembers what was made, and isn't in Git.

## Afterwards

- Files and backups already work: the bucket is part of it.
- Each push to your fork's `main` puts a new version on. See [Update your server](update-a-server.md).
- The disk and the bucket are protected: the command refuses to delete or replace them.
- [Every setting](settings.md) has more options, such as the region or a disk you already have.
