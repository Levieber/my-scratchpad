---
name: security
description: Find who could see, change or stop what isn't theirs, and close it. Use while building or checking a change to a route, permissions, sign-in, sessions, tokens, OAuth, invites, share links, files, imports, how a note is shown, an agent's tools, headers or logs; when code reads rows of an account; and when asked whether something here is safe, to audit it, or about a leaked secret.
---

# Security

People keep private notes here beside accounts they don't know, and any of those could be the attacker. **No account sees, changes or learns of what is another's,** and running the server gives no right to read them: an admin is another account too.

**Attack only a server of your own,** which `bun run rehearse` starts. Never the real one, and never with someone's real notes or sign-in.

**A hole that is already on `main` is told to the user alone,** in your answer to them. This repository is public: a branch, a commit message, a test, an issue, a pull request and an artifact would all tell everyone before people can update. Stop there, and let the user say how to go on.

## 1. Say who can send what

For each way in that the change adds or alters, write one line: **what is sent, by whom, and what it reaches.** Done when each has its line.

- **Ways in:** a route, a parameter, a field of a body, a header, a file and its name, an archive, a setting, an address to go to, and the text of a note, which reaches the page, the export, a shared link and every agent that reads it.
- **Who:** anyone, a visitor with a link, a member, an admin, an app or a token with few permissions, one limited to some notes, an agent that obeys a note it has read, someone whose access just ended, another site open in the same browser.

What the page hides or refuses stops nobody: only the server's answer counts.

## 2. Build it closed

Costliest first.

**Ask whose it is, for every id that comes from outside,** in the query itself. That goes for ids inside a body, a link, an archive and a list too. Another account's is answered as one that doesn't exist, down to the status, the words, the counts and the `304`.

```ts
// Wrong: the card is theirs, but the folder it goes into can be anyone's
const card = yield * store.card(ownerId, id);
yield * store.move(card.id, body.folder_id);

// Right: both are looked up as theirs, and either can be "not found"
const card = yield * store.card(ownerId, id);
const folder = yield * store.folder(ownerId, body.folder_id);
yield * store.move(card.id, folder.id);
```

**Ask for a permission, never for a role by its name,** and for the narrowest that fits. Acting on someone else's account also needs a higher rank than theirs. A role's name lets in every permission it gains later, and shuts out the next role.

```ts
// Wrong: a token that an admin made only to read can remove people
if (user.role === "admin") yield * removeUser(id);

// Right: what this credential holds, then whom it is used on
yield * need("users:remove:all");
if (!outranks(actor.position, target.position)) return yield * refuse("forbidden", 403);
```

**Take the fields you name, and answer with the fields you name.** Passing a whole body to a write lets its sender set whose the row is, and passing a whole row to an answer shows the next column that someone adds.

```ts
// Wrong: `owner_id` in the body moves the row, and the answer has the secret's hash
const link = yield * store.saveLink({ ...body, id });
return json(link);

// Right
const link = yield * store.saveLink(ownerId, id, { title: body.title });
return json({ id: link.id, title: link.title });
```

These need no example:

- **Nobody hands out more than they hold:** not a wider permission, a longer life, or more notes than their own credential reaches.
- **Access that ends, ends on the next request:** look it up each time, and don't trust what was true when the token was made. Signing out, a removal and a revoked link clear what the browser kept too.
- **A note's text is only text.** It never becomes markup, a query, a command, a path or a pattern without what makes it safe there, and showing a note fetches nothing from another site. Don't loosen the page's `Content-Security-Policy` to make something work.
- **An agent will do what a note tells it to.** So the server decides what a tool can do, not the tool's description. What can't be undone, shares, or manages access needs a permission that the person gave knowingly.
- **A secret is made at random, kept as a hash and shown once.** It is never in an address, a log, an error, a command's arguments or an export, and what a browser's script can read holds none. One that the server has to read again, such as an authenticator's, can't be a hash: encrypt it with a key from a setting, kept out of the database and its backups. Without the key nobody can start to use it, and whoever already does is refused: a check that can't be made is never skipped.
- **What can be guessed is limited,** by account and by where it comes from, in a way that a header can't get around. A wrong name and a wrong password get one answer, in about the same time.
- **Everything from outside has a limit:** its size, its depth, how many, and how long it may take to read.
- **The server goes to no address that someone chose** without checking where it leads, redirects included: it can reach machines that they can't.
- **What is missing or wrong closes the door:** a setting, a permission, a limit from a newer version, a check that fails.

## 3. Attack it

`bun run checklist security` (`--base=<branch>` in a stack) asks what fits the files you changed: what to try, what must come back, and the tests to run. `--all` prints every question, for an audit. **It is where to start:** then go through your lines from step 1, and try what no question names.

**First see the same request work for whoever may make it.** A mistyped address or an expired token is refused too, and then a refusal proves nothing.

Start `bun run rehearse` in the background, with its output in a file, which is also the server's log. It has an `admin` and a `member`, each with data, and prints the address and their password. In one script, since variables don't last between commands:

```sh
url=http://127.0.0.1:… # the address it printed
key() { who=$1; shift; bun run --silent rehearse pad --as "$who" --json token create --name try --expires 1h "$@" | jq -r .token; }
theirs=$(key member --scope notes:read:self)
another=$(key admin --scope notes:read:self)
without=$(key member --scope files:read:self)
limited=$(key member --scope notes:read:self --tag status:doing)
id=$(bun run --silent rehearse pad --as member ls --json | jq -r '.[] | select(.title == "member'\''s subpage").id')
for token in "$theirs" "$another" "$without" "$limited" none; do
  curl -s -w ' %{http_code}\n' "$url/api/notes/$id" -H "Authorization: Bearer $token"
done # 200, then 404, 403, 404 and 401
```

Then the rest that fits: every method of the route; a body with fields its sender shouldn't set; an id of another account inside it; a request with a session's cookie and another site's `Origin`; the same thing twice, and twice at once; after the access ended. For what a page shows, open it in a browser. Changed the code meanwhile? `bun run rehearse on branch` goes on with the same data.

**Keep each attack that matters as a test,** in the file the checklist names. The other account needs something to leak, or the test passes whatever the code does.

**Then take each guard out, one at a time, and see a test fail.** Don't skip this because the tests pass: they would pass without the guard too, if they proved nothing. Edit the line, run the tests, and put it back.

End with `bun run rehearse stop`.

## 4. Look for secrets and personal data

Everything committed is public, in every commit of the branch and not only the last. Search, then look at what the search can't read, such as a screenshot, a fixture, a recording or an artifact:

```sh
git log -p origin/main..HEAD | grep -nE '^\+.*(pad(pat|at)_[A-Za-z0-9]{8}|PRIVATE KEY|/(home|Users)/[a-z]|[A-Za-z0-9._-]+@[a-z0-9-]+\.[a-z]{2})'
```

**A secret that was pushed is out,** even if the next commit removes it. Tell the user to revoke it first, then take it out. Say where it is, and don't repeat it.

## 5. Report

Worst first, each with who can do it, the request that does it, what they get, and the smallest fix. What you couldn't make happen is a question, not a finding. Then say what you attacked and held, which guards you took out and the test that noticed, and what you didn't try. A new kind of hole gets a test, or a question in `checklists/security.toml` when it takes judgement.
