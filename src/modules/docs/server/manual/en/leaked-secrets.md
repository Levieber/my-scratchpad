---
title: When a key or a link leaks
summary: What each token, link and key opens, how to end or replace it, and what to check afterwards.
---

End or replace it first, and look for what happened later. Deleting the message, the commit or the file it was in is not enough: someone may have copied it.

## Something of one account

Each person does this in their own account:

- **An access token** does what its permissions allow. **Account & access › Access tokens** lists when each was last used. Revoke it, and make another for the tool that needs it.
- **A connected app or agent,** or the computer it runs on: disconnect it in **Account & access › Connected apps**, and connect it again.
- **A shared link** shows its note to whoever has it. In **Shared**, renew it to get a new link, or revoke it.
- **A password:** change it in **Account & access › Account**. Your other browsers are signed out. **Access tokens and connected apps go on working**, so look at both lists too: whoever got in may have added one.
- **A lost phone or computer:** sign it out in **Account & access › Devices**, and disconnect the apps that ran on it.

An invite or a password reset link that went to the wrong person is revoked in **Account & access › Invites** or **Members**. If it was already used, see who joined, or reset that password again.

Then look at the activity and the trash for changes you didn't make.

## The bucket's keys

They open every file and every backup, of all accounts, and can delete them. Backups hold the notes and their history. The keys are in `PAD_BACKUP_ACCESS_KEY_ID` and `PAD_BACKUP_SECRET_ACCESS_KEY`, and in the same names starting with `PAD_FILE_` when files have a bucket of their own.

1. At your provider, make a new key for the same bucket. On Railway, the bucket's **Credentials** tab makes new ones in place of the old.
2. Put it in the server's settings, and restart the server. On Railway, check that the variables of the `web` service have the new values, and redeploy it.
3. In **Account & access › Data & backups**, choose **Back up now**, and open a note with a photo. Both work when the new key does.
4. Delete the old key at your provider. Until then it still opens the bucket.
5. Check that the backups of before are still listed. If your provider keeps a record of access, look for what you don't recognise.

What was in the bucket may have been read, and a new key doesn't change that. Tell the people who use your server, so that each can replace what they had written in a note, such as a password.

## The settings of the server

When a company that hosts your server says that its customers' variables leaked, treat every secret in them as leaked:

- **The bucket's keys:** as above.
- **`PAD_SETUP_TOKEN`** creates the first account, and opens nothing once that account exists. Take it out of the settings.
- **`RAILWAY_API_TOKEN` and `CLOUDFLARE_API_TOKEN`** are on the computer you deploy from, and not on the server. The first reaches the server, its variables and its disk, and the second your domain. Revoke each where you made it, and make another. After the first leaks, replace the bucket's keys as well.

The `.infra/.alchemy` folder can hold the bucket's keys too. Treat a copy of it as a leak of them.

## The database, or a copy of it

It has everyone's notes as they are. Passwords, access tokens, sessions and connected apps are kept in a form that can't be used to sign in, but **shared links are kept whole and go on opening their notes**.

1. Each person renews or revokes their links in **Shared**.
2. Each person changes their password. A short or common one can be guessed from what is kept.
3. Each person replaces whatever secret they had written in a note.

## Someone got into the server

They could read everything, and change it. Replacing keys on that machine isn't enough, since they would see the new ones.

1. Stop the server, and keep a copy of its disk to look at later.
2. Replace the bucket's keys.
3. Start on a new machine, with [a copy of the database](backups.md) from before it happened, and the new keys. It stops the first time, and its log gives the setting that [hands it the bucket](files-and-backups-bucket.md).
4. Each person changes their password, revokes their access tokens, disconnects their apps and renews their shared links.
