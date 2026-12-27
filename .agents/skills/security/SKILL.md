---
name: security
description: Check a change to routes, scopes, sign-in, sessions, tokens, OAuth, share links, rendering of note content, headers, logs, or anything reading another account's rows. Attack steps and the test that holds each rule. Use while building such a change and again in check-change.
---

# Security

Every account's notes are private from every other account, admins included. Migrations, deletes and backups also follow [risky-change](../risky-change/SKILL.md).

1. **Name what is exposed:** for each new or changed input (route, parameter, header, note body, redirect address), write down who can send it: anyone, a signed-in account, an app with a narrow scope, or an agent.
2. **Attack it:** run `bun run checklist security` (`checklists/security.toml`), which prints what to try for the files you changed, the answer that must come back, and the tests that hold it. Try each on a throwaway server (`testServer`, or `PAD_DB=$(mktemp -d)/pad.db PAD_PORT=7790 bun src/server.ts`), never on production. Then attack what step 1 named and the list doesn't ask about. Keep each attempt that matters as a test in the file named.
3. **Look for secrets and personal data in the diff:** `git log -p origin/main..HEAD` for tokens, emails, home-folder paths and real notes, in commits, fixtures, screenshots and artifacts alike. A secret that was pushed is revoked first, then removed.
4. **Report:** who can do it, the request that does it, what they get, and the smallest fix. Something you couldn't reproduce is a question, not a finding. A hole already on `main` goes to the maintainer privately, never in a public issue or PR.

Why it is built this way: sessions and signing in ([docs/http.md](../../../docs/http.md)), what clients may store ([docs/tokens.md](../../../docs/tokens.md)), headers and client addresses ([docs/deployment.md](../../../docs/deployment.md)).
