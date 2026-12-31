---
title: Access tokens for scripts
summary: Let a script or a tool that can't open a browser use your notes, with only the permissions it needs.
---

A token stands in for your sign-in, in a script, an automation or a machine with no browser. For an app or an agent that can open your browser, [connect it](connect-an-agent.md) instead.

1. In <<ui:accountNav.title>> › <<ui:accountNav.tokens>>, choose <<ui:settings.newToken>> and name it after what will use it.
2. Choose when it expires, and only the permissions it needs. To read notes, that is one.
3. To let it read only some notes, fill in <<ui:limit.label>>.
4. Choose <<ui:settings.createToken>> and copy it. It is shown once.

What it writes is signed with the token's name, unless you choose <<ui:settings.tokenAuthorHuman>> in <<ui:settings.tokenAuthor>>. The list says when each was last used. <<ui:settings.tokenRevoke>> ends one at once.

**Whoever has the token can do what it allows.** Keep it where the tool keeps its secrets. Never put it in a note, in code or in a web address. If it leaked, revoke it and make another: see [When a key or a link leaks](leaked-secrets.md).

<!-- advanced -->

## With `pad`

On a machine of your own with no browser, sign in with it once. `read` waits for you to paste the token and press Enter, without showing it:

```sh
read -rs TOKEN
echo "$TOKEN" | pad login https://notes.example.com --token-stdin
```

Is `pad` on this machine signed in with a token that has <<ui:oauth.scopes.tokens:manage:self>>? Then it can make the other machine's token and hand it over at once, with nobody seeing it. `pad` prints the token alone for the next command to read, and its id and expiry beside it for you:

```sh
pad token create --name server --scope notes:read:self |
  ssh server pad login https://notes.example.com --token-stdin
```

In a script, give it for each command, with the token from where the script keeps its secrets:

```sh
PAD_URL=https://notes.example.com PAD_TOKEN="$TOKEN" pad ls '#market'
```

## Over HTTP

Send it in a header:

```sh
curl -H "Authorization: Bearer $PAD_TOKEN" "https://notes.example.com/api/notes?q=%23market"
```

Where `pad` is signed in, `pad api` sends the same request with its sign-in, and you handle no token:

```sh
pad api /api/notes -X GET -f "q=#market"
pad api /api/notes -f "body=Buy milk" -f "tags[]=market"
```

It asks nothing before it deletes or changes something. `pad api --help` shows the rest.

Every address and what it needs is in the [API reference](/openapi.json), and `/llms.txt` is a short index of it.

- **`401`:** the token is wrong, expired or revoked. Make another.
- **`403`:** the token is right and doesn't have a permission, which the answer names. Trying again won't help.
