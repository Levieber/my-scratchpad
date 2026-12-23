---
title: Writing notes
summary: Write, format and link notes, tick off tasks, and go back to an earlier version.
---

<<ui:shell.newNote>> opens an empty note, which saves as you type, even offline. <<ui:editor.write>> is where you type and <<ui:editor.read>> shows the result.

- **Format** with the buttons above the text, such as <<ui:write.bold>>, <<ui:write.heading>> and <<ui:write.bulletedList>>.
- **Link** to another note with <<ui:write.linkToNote>>. The other note shows it under <<ui:editor.linkedFrom>>.
- **Tick off tasks** in <<ui:editor.read>>: click a task's checkbox.
- **Go back** with <<ui:editor.history>>: pick a version and choose <<ui:history.restoreThis>>.
- **Delete** with <<ui:common.delete>>. The note stays in <<ui:trash.recentlyDeleted>> for <<trash-days>> days, where you can restore it.

<!-- advanced -->

A note is markdown, kept exactly as written:

- `- [ ] item` is a task to do and `- [x] item` one that is done.
- `[[Note title]]` links to a note by its title or id, and `[[id|text]]` shows other words. Typing `[[` suggests notes.
- Tables, strikethrough and web addresses work as on GitHub. HTML shows as text.
- A fenced block named after a component, such as `pad-view`, shows live.

Renaming a note can update the links to its old title: the app offers it, and `pad set --update-links` or `update_links` do it from outside.
