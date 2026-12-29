---
name: client-apps
description: Build or change an app that connects to Scratchpad from inside another program, such as the Raycast extension, or start one for a new host such as a launcher, an editor or a browser. Use when adding a command, an action, a widget or a setting to the extension, when choosing what an app may do or how it signs in, when it has to work with an older or a newer server, and when preparing it for a store. Also use when a connected app asks to sign in again and again, shows the wrong account's notes, or a test in test/integrations/raycast.test.ts or test/e2e/raycast.test.ts fails.
---

# Connected apps

An app runs inside a program that isn't ours (its host), on someone's computer, and talks to the person's server. Three things follow. The host decides how it looks and whether it is accepted. The person approves what it may do, once, and rarely looks again. And the app and the server are updated apart.

The rules come from the standards for sign-in ([OAuth for native apps](https://www.rfc-editor.org/rfc/rfc8252) and its [security practices](https://www.rfc-editor.org/rfc/rfc9700)), from each host's own rules, and from what went wrong here.

## 1. Look before you write

1. **Read the host's rules today,** not from memory: what it refuses, how it signs in, where it keeps a secret, what it can show. For Raycast they are in section 6. Link what you relied on in the pull request.
2. **Read the app from its manifest to its requests.** Each app is a folder of its own in `integrations/apps/`.
3. **Hold what is there against the rules below.** That a command does something doesn't make it right, so check one before you copy it. Report what breaks a rule, even in code you don't touch, and don't fix it in the same change unless asked.
4. **Write down what the person sees in each case** before the first line: loading, none, many, no connection, not signed in, signed in without the permission, a server of another version, a note that changed meanwhile.

## 2. Choose what it does

- **An app is for what is quicker there than in the web app,** such as finding, capturing and a small change. Whatever needs room, or is done once a year, opens the web app at the right page. Managing accounts, sign-ins and tokens is never in an app.
- **Use what the host does well,** such as its search, its hotkeys or the text selected in another program, in place of a copy of our screens.
- **Each capability is in the app or has its reason** in `contracts/clients.toml`. A reason says why a person is better served elsewhere, or what the host can't do. "Not built yet" isn't one.
- **Take only what the person pointed at.** A command that saves the selection doesn't fall back to the clipboard, which may hold a password.
- **What is there already stays.** People give a command a hotkey, and its name is what holds it.
- **A feature that needs one more permission costs everyone an approval.** Say so in the plan, and load `security` before you add it.

**An app for a new host** starts with a plan and a yes from the user. One page: first what the user has to decide, then what the app does first, what it can't do of the rules below and why, how it is installed, and who keeps it up to date. How it is built comes after the yes.

## 3. Build it

1. **The rule goes on the server or in `domain/`,** not in the app, or the other clients answer differently. Needs a new route or field: load `architecture` now.
2. **Share the types, the error codes and the sign-in** (`src/client/oauth.ts`), and copy none of them. `test/architecture.test.ts` says what an app may import.
3. **Keep the requests apart from the host's own code,** so that a test can run them against a real server without the host.
4. **Send a write with the version it was read at,** so that it is refused when the note changed since. Adding to the end overwrites nothing, and needs none.
5. **Change what tells people about it:** `contracts/clients.toml`, and the app's own README and changelog. Load `writing-docs`. Each app is a client of its own there.

## 4. Sign in

- **In the person's own browser, with PKCE,** never in a view inside the app, which could read the password. Never ask for a token to paste when the host can open a browser.
- **No secret of ours is in the app.** Anyone can read what is shipped, so it registers as a public client.
- **The address it comes back to:** an `https` one that the app owns, or the person's own computer (`127.0.0.1` with any port), or a scheme of the host's. When the person has to trust it first, the app shows the exact address and says where to add it.
- **A host may give all its extensions the same address.** Then the address doesn't prove which one is asking, and only the person's approval does. So the app gives its real name, and never tries to skip the approval.
- **What it writes is the person's,** since they pressed the key: it asks to be recorded as them, and they confirm it.
- **Tokens go in the host's encrypted storage** and in the `Authorization` header. Never in a setting that is shown or synced, an address, a log or an error. A host without such storage is a decision for the user: say who could read the token there, and ask for even less.
- **An address without `https` sends the token in the clear,** unless it is the person's own computer. Say so before they sign in.
- **Signing out ends it on the server too,** and removes what the app kept.

**Ask for each permission a command uses, and no other.** The person reads every one on the consent screen, and a stolen token can do all of them. When a command goes, so does its permission. Ask the host for as little too: the page that is open when the person presses the key, not every page.

**Renew once, one at a time.** A refresh token works once, and using it twice ends the sign-in. A command and a widget are often two processes, so one lock covers both, and whoever waited reads what the other left. After a second `401`, stop: only a refusal that says the sign-in has ended asks for a new one. No connection, or a server that fails, doesn't.

**Only what the person opened may ask them to sign in.** Several requests share one question. What runs by itself, such as a widget, says how to sign in and opens nothing.

## 5. Rules, costliest first

**Keep nothing of one account where another can see it.** The person changes the server, or signs in as someone else, and the notes kept from before are still there.

```ts
// Wrong: after signing in as someone else, the last person's labels show first
cache.set("labels", labels);

// Right: kept for this server and this sign-in, and gone with them
cache.set(`${serverUrl} ${signInId} labels`, labels);
```

- **A token goes only to the server that gave it.** When the address changes, the sign-in from before isn't used.
- **Signed out shows nothing kept.** No connection may show it, marked as old.

**The server comes first.** What an app needs is released in the server, and only then in the app. From then on the two are updated apart, so each has to stand the other being of another version.

- **What an installed app uses stays in the API.** Taking away a route, a field or a permission breaks the apps that nobody has updated: load `architecture`, and the pull request's title has a `!`.
- **A value the app doesn't know is shown plainly,** and never breaks the rest of the list.
- **What the server doesn't have yet is said by the one command that needs it,** and the others go on working. Each person updates their own server when they have time.

```ts
// Wrong: a server from before labels refuses the whole sign-in, for a permission it doesn't know
const scope = SCOPES.join(" ");

// Right: ask for what this server has (its metadata lists it), and let the one command say what it needs
const scope = SCOPES.filter((name) => metadata.scopes_supported.includes(name)).join(" ");
```

- **A missing field shows nothing in its place,** never `undefined` or a wrong date, though its type says that it is there.
- **A missing route says "Update your server to use this".** Tell it apart from a note that is gone.
- **A sign-in made before a new permission doesn't have it.** Say which one is missing, offer to sign in again, and keep what the person typed. Keep the old sign-in until the new one is approved, or someone who changes their mind has lost what worked.

**Never lose what the person typed or selected.** The host closes the window, and the text goes with it.

```ts
// Wrong: the line they typed is gone with the message
await createLabel(name).catch((error) => toast(error.message));

// Right: the message holds a way to get it back
await createLabel(name).catch((error) =>
  toast(error.message, { action: "Copy Text", run: () => copy(name) }),
);
```

- **Trying again never saves twice.** When no answer came, the note may be there already. Saving it again answers what the first try made, not a second note or an error.
- **Give up on a server that doesn't answer,** and say that the note may have been saved.
- **A form stays open, with everything in it,** until the server has said yes.
- **Say that something is saved only after the server answered.**

These need no example:

- **Expect a note's text to be written by someone else.** Nothing in it runs, or opens by itself. A link opens when the person chooses it.
- **Making something public, deleting and signing out are never the first action** of an item, or on a key next to a harmless one. Deleting asks or can be undone. After sharing, the way to stop is there.
- **Not read yet isn't empty.** Show that it is loading, then the notes, or that there are none. A list goes on past its first page.
- **A failure says what to do,** with the server's own message, and its request id when the server failed. An unknown error isn't "signed out".
- **Never type a number that the server decides,** such as how long the trash keeps a note.
- **Send nothing to anyone but the person's server:** no analytics, no error reports, no pictures from elsewhere.
- **Wait for the person to stop typing** before a search, and drop the answer to the one before. What refreshes by itself does so rarely.

## 6. Raycast

What is only true of this host. The app is `integrations/apps/raycast/`.

**Its rules,** which decide whether the Store takes it: the [extension guidelines](https://manual.raycast.com/extensions-guidelines), [preparing for the Store](https://developers.raycast.com/basics/prepare-an-extension-for-store) and its [best practices](https://developers.raycast.com/information/best-practices). `bun run lint` holds those that its own lint plugin knows. These it doesn't:

- **US English only,** with no translations of ours. The app's documentation stays in both languages.
- **No command for settings:** they are preferences. A required one with a default is never asked for, so give the server's address none.
- **A new screen is pushed,** never put in place of the one that is there. A command's first screen sets no title of its own.
- **The empty view comes only after the answer,** or it flashes while loading.
- **A toast's title says what matters by itself,** and its message starts with what to do. The bar cuts a message that doesn't fit, and [over a closed window](https://developers.raycast.com/api-reference/feedback/toast) it may not be shown at all.
- **Don't count on coming back from the sign-in screen.** Keep what was typed somewhere safe before you open it, and open it while the command still runs, not from the message it leaves behind. Then try it in Raycast: approve, cancel, and take your time.
- **No analytics and no access to the Keychain.** A program it downloads comes from its maker's own server, with its hash checked.
- **It has to do more than Raycast does by itself,** such as Quicklinks or Clipboard History.
- **It runs on macOS and Windows:** give both a shortcut, and use nothing that only one has.

**To change it:**

1. Edit commands, widgets and preferences in `integrations/apps/raycast/manifest.ts`, never what it writes into `package.json`.
2. Build it, and commit the files that changes. `ray`, which it runs, needs Node.

   ```sh
   (cd integrations/apps/raycast && bun install && bun run build && bunx tsc --noEmit)
   ```

3. Write the copy that the Store would take, which has to stand alone: `bun run build:raycast`.
4. Add a line for people to the top entry of `integrations/apps/raycast/CHANGELOG.md`, or start one with `## [What changed] - {PR_MERGE_DATE}`: Raycast fills in the date.

**To publish it,** only when the user asks, since it opens a public pull request in their name:

1. `author` in `package.json` is the Raycast name of whoever publishes.
2. A `metadata` folder beside the manifest has three to six pictures, PNG of 2000 × 1250, taken with Raycast's **Capture Window**, all in one theme and with made-up notes.
3. Run `bun run build:raycast`, then `npm run publish` in `dist/raycast-store/`. Everyone gets it by itself once Raycast merges it, so what it needs of the server is in a release before.
4. Raycast changes the images and the changelog when it merges, and refuses the next version without them. Run `npx @raycast/api@latest pull-contributions` in the copy, then bring both back beside the manifest: the next build writes that folder anew.

## 7. See it work

1. **Open it in the host as soon as it runs,** before any review and before the pull request. Tests of the requests say nothing about a screen, and what the host does by itself is found only there. Leave `bun run rehearse` running for a server with made-up notes, and use the address it prints. For Raycast, run `bun run dev` in the app's folder. Go through it with the keyboard alone, then:
   - with the server stopped, and signed out from the web app;
   - leaving half way each screen that belongs to the host, such as its sign-in, with something typed behind it;
   - choosing the action of a message after its command has ended;
   - changing the server, and the account, with the command open.
2. **Can't run the host here?** Raycast has no Linux version. When it is within reach, such as on Windows from WSL, ask the user whether you may drive it: it takes their screen, keyboard and clipboard. Look in their scratchpad for how it was done before. Otherwise say so at the top of your report, with the list of what nobody has seen, for the user to try.
3. **Test the requests against a real server,** in `test/integrations/`: every case you wrote down in step 1, with exactly the permissions the app asks for, and with one fewer.
4. **Test it against a server of another version:** a value that the app doesn't know, then an answer without the new field, without the new route, and without the new permission.
5. **Break each guard and see a test fail.** Take out each one that your change relies on, such as the version of a write, the account in what is kept, the lock or a permission, and put each back. Say in your report which you took out.
6. **Run the tests of the area:**

   ```sh
   bun test test/integrations/raycast.test.ts test/e2e/raycast.test.ts test/scripts/raycast-store.test.ts test/clients.test.ts
   ```

7. **Answer `bun run checklist`.**

In your report, say which cases you ran, which you didn't, which permissions changed, and what you found that already broke a rule.
