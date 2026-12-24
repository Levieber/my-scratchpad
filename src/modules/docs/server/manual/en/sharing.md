---
title: Sharing a note
summary: Give anyone a link that reads one note, and end it when you want.
---

Open the note and choose <<ui:common.share>>, then <<ui:share.create>>. Whoever has the link reads the latest version of the note, without signing in. They can't change it, and don't see its tags, author or history.

Notes it links to or shows in a list aren't shared with it. <<ui:share.shareThem>> includes them.

<<ui:shell.shared>>, in the sidebar, lists every link. There, <<ui:share.revoke>> ends one at once, and <<ui:share.renew>> replaces it with a new link.

<!-- advanced -->

`pad share <id>` makes the link and `pad share <id> --preview` says what it would show without making it. The options `embeds` and `links` include the notes its views show and those it links to.

A shared note is public to whoever holds its link, so an agent shares or revokes one only when asked to.
