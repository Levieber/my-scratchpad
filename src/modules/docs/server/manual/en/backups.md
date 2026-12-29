---
title: Back up and restore
summary: Keep a copy of your notes, bring back what was lost, and rebuild a server with everyone's notes.
---

There are three kinds of copy:

- **An export:** one account's notes in a file you keep. Anyone can make one.
- **The server's backups:** every account, every 6 hours, when the server has [a bucket](files-and-backups-bucket.md).
- **A copy of the database:** the whole server, accounts and passwords included. Whoever runs it can make one.

## Export your notes

In **Account & access › Data & backups**, choose **Export all**. Or in a terminal:

```sh
pad export notes.tar
```

It has your notes, their history, views and pins, and a `.tar` has their files too. It works on any Scratchpad server, so this is also how you move to another one.

## Bring back notes from a backup

Do this when notes are gone from the trash too.

1. In **Account & access › Data & backups**, download the backup from before they were lost. **Go to a day** finds the ones of a date.
2. Choose **Import…** in the same place, and pick that file.

Only what is missing comes back. A note that still exists stays as it is, so nothing you wrote since is lost. A note that is in the trash isn't touched either: restore it there.

## Copy the whole database

Without a bucket, this is your backup. Stop the server first, so the copy is whole. With the `compose.yaml` of [Install your own server](install-a-server.md):

```sh
docker compose stop scratchpad
docker compose cp scratchpad:/data ./scratchpad-copy
rm -f scratchpad-copy/server-id.pad.db
docker compose start scratchpad
```

The file it leaves out says which server this is, so that a copy you start elsewhere can't change [the real one's bucket](files-and-backups-bucket.md).

Without Docker, stop the server and copy `pad.db`, in `.local/share/scratchpad`. Keep the copy private, and on another machine.

To go back to it, put it in place of the current one. **Everything written after the copy is lost.**

```sh
docker compose stop scratchpad
docker compose cp ./scratchpad-copy/. scratchpad:/data
docker compose start scratchpad
```

Files are in the bucket, not in this copy.

## Rebuild a server from its bucket

When the database is lost and you have no copy of it, the backups in the bucket have everyone's notes. They don't have accounts, passwords, connected apps, access tokens or shared links, so those are made again.

Each backup is named `pad-<account>-<date>.json.gz`, by the account's id and not its username. Write down now whose is whose: each person sees the id in the name of a backup they download.

You need the [AWS command line](https://aws.amazon.com/cli/), which works with any S3 bucket, and the settings your server has for it.

1. Get the backups. `read` waits for you to paste the secret key and press Enter, without showing it:

```sh
export AWS_ACCESS_KEY_ID=your-key-id AWS_DEFAULT_REGION=us-east-1
export AWS_ENDPOINT_URL=https://s3.example.com
read -rs AWS_SECRET_ACCESS_KEY && export AWS_SECRET_ACCESS_KEY
mkdir -m 700 restore
aws s3 cp --recursive s3://notes/backups/ restore
```

2. Start an empty server with the same settings and bucket. It stops, because the bucket is still the lost server's: add the `PAD_REPLACES_SERVER` setting that its log gives, and start it again. Open it with its setup token and create the first account, which gets the first account's id again: `owner`.
3. In **Account & access › Invites**, invite each other person, and wait until they have signed in. Leave out who had already left.
4. Give each invited person their files. Their account has a new id, which is in the name of the backup that **Back up now** makes for them:

```sh
aws s3 cp --recursive s3://notes/files/OLD-ID/ s3://notes/files/NEW-ID/
```

5. Give each person their own newest backup from before the loss, and nobody else's. They choose **Import…** in **Account & access › Data & backups** and pick it. The first account does the same with `pad-owner-…`.
6. Check that notes and files open, then delete the `restore` folder. Everyone connects their apps and agents again, and shares again what was shared.

Files wait 30 days in the bucket for their notes to come back, and longer while a backup lists them.

## Practise before you need it

Import a backup into a server on your computer, which changes nothing in the real one. Don't give it the bucket's settings: a server to practise with needs none.

In a terminal, check where `pad` points first, with `pad status`. In a coding agent's terminal it is the agent's server, and `pad` refuses to run when `PAD_URL` names another one.
