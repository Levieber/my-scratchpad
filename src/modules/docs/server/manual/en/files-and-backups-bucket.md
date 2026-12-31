---
title: A bucket for files and backups
summary: Give your server an S3 bucket, where it keeps photos, files and an automatic backup every 6 hours.
---

Notes are in the server's database. Photos and other files go in a bucket, which is storage that speaks S3, such as Cloudflare R2, Railway's, or [VersityGW](https://github.com/versity/versitygw) on a server of yours. The server also saves a backup of every account there every 6 hours. Without a bucket, notes can't have files and nothing is backed up by itself.

## Set it up

1. Make a bucket at your provider, and a key that can read, write, list and delete in it. Keep it private, and don't add a rule that expires old objects: it would delete files still in use.
2. Set these on the server, in `scratchpad.env` if you followed [Install your own server](install-a-server.md):

```sh
PAD_BACKUP_BUCKET=notes
PAD_BACKUP_ENDPOINT=https://s3.example.com
PAD_BACKUP_ACCESS_KEY_ID=your-key-id
PAD_BACKUP_SECRET_ACCESS_KEY=your-secret-key
```

3. Some providers need one of these too:

```sh
PAD_BACKUP_REGION=us-east-1
PAD_BACKUP_URL_STYLE=path
```

The region is `auto` unless you set it. `path` is for servers that don't give each bucket an address of its own, as VersityGW.

The key opens everyone's files and backups. If it leaks, see [When a key or a link leaks](leaked-secrets.md).

4. Restart the server: `docker compose up -d`, or `sudo systemctl restart scratchpad`. With a setting missing it doesn't start, and its log names it.
5. In **Account & access › Data & backups**, choose **Back up now**. A line says how many accounts were saved.

## One server for each bucket

The first server to use a bucket marks it as its own. Another one stops as it starts, and its log says the bucket belongs to another server. Otherwise it would take the first one's files for leftovers and delete them, and its backups too. To try things out, use another bucket, or none.

When a server replaces another, on a new machine or after its disk was lost, give it the bucket:

1. Stop the old server, if it still runs.
2. Start the new one. It stops, and its log gives a setting such as `PAD_REPLACES_SERVER=4f0c…`. Add it to the server's settings, and start it again.

Once it has started you can take the setting out.

## Files in a bucket of their own

To keep files away from the backups, set the same names starting with `PAD_FILE_` for the second bucket: `PAD_FILE_BUCKET`, `PAD_FILE_ENDPOINT` and the others. It takes nothing from the `PAD_BACKUP_` ones.

If the server already has files, copy everything under `files/` to the new bucket before you change the setting. Files that aren't there don't open.

## What is in it

- `backups/`: a file for each account and time. Each is kept for 7 days, then one a day for 60 days and one a month for 13 months.
- `files/`: the files of each account's notes.
- `uploads/`: parts of files on their way.

A file that no note uses, not even an older version of one, is hidden after 30 days. It is deleted about 13 months later.
