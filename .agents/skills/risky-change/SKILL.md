---
name: risky-change
description: Make a change that could lose someone's data, show it to another account or break the deploy, so that it can be undone. Use before writing a migration, a new way to delete, or a change to import, export, backups, accounts, sign-in or sharing; when notes already saved would be read or shown differently; when touching settings, src/config/, the Dockerfile, scripts/start.sh or .infra/; and when asked to rehearse, deploy, go back a version or restore a backup.
---

# Risky change

Other people keep their notes on this server, and a merge puts the change in front of all of them. Build it so that it can be undone, try it on two accounts, and have a backup from just before it goes live.

**Never skip the rehearsal, the backup or `## Risk`,** however small the diff is. If you can't do one, say so at the top of the pull request, and leave it open. **The user merges,** always: never turn on auto-merge.

**Production is only for looking.** Never edit its database, its disk, its bucket or its settings by hand, and never open another account's notes or backups. When something there has to change, say what, and let the user do it.

## 1. Say who it can hurt

Before any code, write down for this change:

- **What could be lost, shown or stopped,** and who would notice: an admin, a member, an agent, a connected app, someone with a shared link, a person who runs their own server.
- **What an account from before it sees:** one with many notes, one with none, one whose data has the oddest shape allowed.
- **How to go back,** and what stays changed after going back.

Is the only way to do it to remove or rewrite what is saved? Stop and ask the user first.

## 2. Build it so that it can be undone

**Add to what is saved, and never rewrite it.** Going back runs the old code on the new database, so the old code must still find what it reads. A migration adds a table, an index or a column with a default, or copies into one. It never drops, renames or changes a value in place, and one that has shipped is never edited, renamed or moved.

```ts
// Wrong: the version before still asks for `label`, and every card fails to open
["ALTER TABLE cards RENAME COLUMN label TO title"];

// Right: both versions find what they read, and the new code writes both columns
["ALTER TABLE cards ADD COLUMN title TEXT", "UPDATE cards SET title = label"];
```

**Check a default against every account.** The one that is right for the first account can be wrong for the others, and a column that says whose a row is has no right default at all.

**Limit everything to one account:** each query, cache, export, import, backup, link and delete. An admin is no exception. Load `security` when the change touches who may see or do what.

**Delete to the trash.** Delete for good only when that is what was asked, and then:

- Ask the person first, in every client, and say how much will go.
- Delete what the person was shown, and not whatever is there when they answer: another device may have added to it meanwhile.
- When some of many fail, say what is gone and what isn't.
- Find everything that points at what goes, such as a file, a pin, a link or a page under it, and decide what becomes of each.

**Change the export and the import together.** Backups are made of them, so a field that the export leaves out is lost in a restore. Test it with two accounts: export, import into an empty one, compare. An archive from before the change still imports. Accounts, passwords, tokens and share links are never in it. Update `contracts/export-format.md`.

**When what is saved stays the same but reads differently,** such as a tag that means something else, or a list that hides some notes:

- It breaks a habit: the title has `!`, and the description says who is affected.
- Say in the app what was hidden or moved, with a count and a way to see it.
- Keep the old form working for a release when that is cheap.
- If people have to change their notes, give one `pad` command that does it, does nothing the second time, and works on the account that is signed in. Try it in the rehearsal, and put it in the release note.

## 3. Rehearse it

`bun run rehearse` starts a server with a temporary database and bucket, an `admin` and a `member`. Both have notes, history, a view, a pin, a file and something in the trash, and both imported the same archive. **Never start a server by hand for this:** it would read the terminal's `PAD_*` settings, which can be production's.

1. Start it on the version that people have: `bun run rehearse --from main`, in the background, with its output in a file. That file is also the server's log. Wait for the line that starts with `Accounts:`.
2. Add what the change is about and the accounts lack, with `bun run rehearse pad [--as member] …` or in the app at the address it prints: a shared link, a form, a recurring note, a note of the oddest shape.
3. Keep what each account has, outside the repository:

   ```sh
   out=$(mktemp -d)
   for who in admin member; do
     bun run --silent rehearse pad --as $who export --deleted - | jq -S 'del(.exported_at)' > "$out/$who-before.json"
   done
   ```

4. Go forward, back and forward again: `bun run rehearse on branch`, then `on main`, then `on branch`. After each, export both accounts again under another name. The server starts, its log has no error, and `diff` shows only what the change adds on purpose. This is what shows that you can go back.
5. **Use the change on `branch`** in both accounts, then go on to `main` and back: what was written with it is still there, or you can say what isn't.
6. Try to reach each account's data from the other by its id: the answer is "not found", for the admin too.
7. `bun run rehearse stop` deletes the server and its data. Delete `$out` too.

**Does it change how the notes people already have are read?** Made-up ones are too tidy. Ask the user for an export of their own (`pad export --deleted <file>`, in a terminal of theirs), import it with `bun run rehearse pad import <file>` before you keep what each account has, and delete it at the end. No real note goes in a test, a screenshot or the pull request.

A rehearsal runs the code, not the image or the start script. For those, see "Settings, the image and the deploy".

## 4. Write `## Risk` in the pull request

- What could go wrong, and who would notice.
- What the rehearsal showed: how many notes, views, pins and files each account had at first, forward and back, and what you did not try.
- How to go back, and what a `git revert` leaves behind: a migration that ran stays.
- What to do if data is lost, from "If it goes wrong".
- **Before merging,** as a box left for the user: the backup below, with its commands.

## 5. Back up, then merge

The backup is the user's to make, **just before the merge:** one from the day the pull request was opened lacks everything written since. An agent's sign-in can't make one (`403`), on purpose. Never ask for more permissions, and never use the user's own sign-in. Give them this, for a terminal of their own:

```sh
pad backups run                          # every account, by an admin
pad export --deleted before-<change>.tar # their own notes and files, outside the repository
```

`count` in the first answer is how many accounts were saved. It has to match the members in the app's **Account & access**: when one is missing, don't merge. A server without a bucket has no backups: stop it and copy its database.

## 6. See it live

1. `GET /api/health` answers 200, with the merged commit as its `version`.
2. The log has no new error.
3. The user's own notes, views and pins are as many as in their export.

If one of them fails, say so at once, and go on below.

## If it goes wrong

1. **Stop it first:** open a pull request that reverts the change. The rehearsal showed that the old version runs on the new database. Don't write a migration in a hurry to undo one.
2. **Find out what is lost, and whose,** before bringing anything back. Each account restores its own backup, and never another's.
3. **Bring it back** the way that fits:
   - **Notes in the trash:** restore them there. An import skips them.
   - **Notes that are gone:** import the backup (**Account & access › Data & backups**, or `pad import <file>`). It adds what is missing and leaves the rest as it is.
   - **Notes that are there but damaged:** an import skips these too. If the damage was saved as an edit, `pad history <id>` lists the revisions, and `pad revert <id> <revision>` goes back to the last one from before it. If it wasn't, import the backup into a rehearsal and copy the text from there.
   - **Everything:** follow `src/modules/docs/server/manual/en/backups.md` to put back a copy of the database, or to rebuild a server from its bucket. Whatever was written after the copy is lost, so the user decides.
4. **Check** what each account has against its backup.

## Settings, the image and the deploy

**Read a setting** in `src/config/` alone, with Effect's `Config`:

- Make one that is missing or wrong stop the server or leave the feature closed, never open. Try both.
- A rehearsal runs without it. Try each value with the start script's command below, with the setting added to it.
- Can a value of it delete something, or show it to more people? Say so where people read about the setting, and what happens at the next start.
- Make a secret `Redacted`, and put it in no default, log, image or file of the repository.
- A server that doesn't have it yet still starts after the update: give it a default, or say in the release note what to set.
- Add it to `src/config/settings.ts`, with its words in both languages when a person sets it, and run `bun run build:settings`. Change `test/config.test.ts` with it.

**The image** is what runs in production. Build it, start it on an empty disk, and ask for its health:

```sh
docker build --build-arg PAD_COMMIT=$(git rev-parse HEAD) -t scratchpad-try .
docker run -d --rm --name scratchpad-try -p 127.0.0.1:7788:7777 scratchpad-try /app/pad-services
curl --retry 10 --retry-all-errors --retry-delay 1 localhost:7788/api/health
docker logs scratchpad-try
docker stop scratchpad-try && docker image rm scratchpad-try
```

**The start script** is for a server without the image. Give it its settings one by one, so that none of the terminal's gets in:

```sh
home=$(mktemp -d)
env -i PATH="$(dirname "$(bun -e 'console.log(process.execPath)')"):/usr/bin:/bin" HOME="$home" \
  PAD_DB="$home/pad.db" PAD_PORT=7799 sh scripts/start.sh services
```

**The infrastructure** is all in `.infra/alchemy.run.ts`. Nothing is changed on a provider's site, or in a file of the provider's own.

- Protect what holds data from being deleted or replaced, and never take that off to make a plan pass.
- `bun run lint:iac` checks it.
- `bun --cwd .infra run plan` changes nothing. Ask the user to run it and show you the result. It needs their `SCRATCHPAD_…` settings (`.infra/alchemy.run.ts` reads them at its top) and the tokens of both providers. It also needs the checkout they deploy from: what was already made is remembered in an `.alchemy/` folder beside that file, which isn't in Git, so a new worktree doesn't know of it.
- A line of the plan that creates, replaces or deletes a disk, a bucket or a project that already exists is a reason to stop.
- Deploy only the part that the change is about, when the plan shows more than that: `--include '<name>'` takes the resource with that name in the file and what it depends on, and `--exclude '<name>'` leaves one out. Give `plan` the same options first, so that what was read is what is applied.
- Run `deploy` only after the user has read that plan and said yes. What exists and it doesn't know yet is taken over with `--adopt`, tried on a throwaway project first.

**What is only true of today's hosting,** which is Railway:

- A push to `main` deploys it, and migrations run as the server starts. One that fails keeps the server from starting.
- The database is one file on one disk, so one server runs at a time. A second one on the same bucket refuses to start.
- `railway logs --json --lines 500 | jq -c 'select(.level == "error")'` reads the errors in the log.
