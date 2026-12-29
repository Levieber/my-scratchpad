---
title: Sharing a note
summary: Give anyone a link that reads one note, and end it when you want.
---

Open the note and choose <<ui:common.share>>, then <<ui:share.create>>. Whoever has the link reads the latest version of the note, without signing in. They can't change it, and don't see its tags, author or history.

Notes it links to or shows in a list aren't shared with it. You can include them when you make the link, or later with <<ui:share.shareThem>>. <<ui:share.onlyThis>> ends the links they got that way and keeps the one of this note. A note that already had a link stays shared. One that got its link this way loses it, even if you have sent that link to someone.

Its images and files are shared with it, and only through the link: revoking it closes them too.

<<ui:share.previews>> lets chat apps show the note's title and first line when you send the link. Leave it off for anything private: the link may then be recorded in the logs of the servers it goes through.

<<ui:shell.shared>>, in the sidebar, lists every link. There, <<ui:share.edit>> changes what is shared with the note and its link previews, <<ui:share.revoke>> ends one at once, and <<ui:share.renew>> replaces it with a new link.

A visitor sees what a component such as `pad-stat` shows, and never the search or formula in its block. When the app can't be sure that a block was taken out whole, it leaves out all the text of the note, and you are told so when you share it. Correct the note and the same link shows its text. Look at its blocks:

- The fence that closes a block is indented by three spaces at most, counted from where the block is.
- In a quote, each line of the block starts with `>`, empty ones too.
- A block in a footnote needs the text to refer to that footnote.
- A note with a block and thousands of footnotes is too much to check. Split it.

<!-- advanced -->

`pad share <id>` makes the link and `pad share <id> --preview` says what it would show without making it. The options `embeds` and `links` include the notes its views show and those it links to. `--address standard` turns link previews on. Turning them off takes a new link: `pad share <id> --renew --address private`. `pad unshare <id>` ends the link and those it brought in, and with `--along` only the ones it brought in.

A shared note is public to whoever holds its link, so an agent shares or revokes one only when asked to.
