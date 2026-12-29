---
title: Sign-in and forgotten passwords
summary: How people sign in to your server, what to do about a forgotten password, and how to bring back a removed account.
---

Each person has a username, a password and notes of their own. A browser stays signed in until it goes 30 days without use.

- **Account & access › Devices** lists where you are signed in and since when, and signs any of them out.
- **Account & access › Account** changes your password. Your other browsers are signed out. Connected apps and access tokens go on working.

## Someone forgot their password

1. In **Account & access › Members**, someone with a higher role chooses **Reset password** for that person.
2. Send them the link. It works once, for an hour.
3. They open it, set a new password and are signed in.

**Whoever opens the link can sign in as that person**, so send it to them alone. The server sends no email. Members lists the links not used yet, and revokes one sent by mistake.

## The highest account forgot its password

Nobody ranks above it, so its link comes from the server itself. Run the line for how you installed it. The server can stay on:

```sh
# with compose.yaml, in its folder
docker compose exec scratchpad /app/pad-server reset-password
# with Docker alone
docker exec scratchpad /app/pad-server reset-password
# on Railway, with its command line
railway ssh -- /app/pad-services reset-password
```

Without Docker, run this in the folder of the code, as the user the server runs as and with its `PAD_DB` and `PAD_PUBLIC_URL`:

```sh
bun src/server.ts reset-password
```

It prints a link, and nothing changes until the link is used. If several accounts share the highest role, add the username at the end.

## Bring back a removed account

An account that was removed, or that left, is kept for 30 days, unless whoever removed it chose to delete it at once. **Account & access › Members** lists it with the day it will be erased, and **Restore** brings it back with its notes, history, views, pins and password.

Its connected apps, access tokens, shared links and earlier backups don't come back. Only someone with a higher role can restore it.
