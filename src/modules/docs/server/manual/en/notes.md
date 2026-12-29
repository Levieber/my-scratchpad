---
title: Writing notes
summary: Write, format and link notes, tick off tasks, and go back to an earlier version.
---

<<ui:shell.newNote>> opens an empty note, which saves as you type, even offline. <<ui:editor.write>> is where you type and <<ui:editor.read>> shows the result.

- **Format** with the buttons above the text, such as <<ui:write.bold>>, <<ui:write.heading>> and <<ui:write.bulletedList>>.
- **Link** to another note with <<ui:write.linkToNote>>. The other note shows it under <<ui:editor.linkedFrom>>.
- **Add an image or a file** with <<ui:files.add>>, by pasting it or by dropping it on the text. Images show in <<ui:editor.read>>, a PDF opens in the browser with <<ui:files.preview>>, and other files download. Added offline, it waits on this device and is sent later.
- **HEIC photos**, the kind Apple devices take, are added as JPEG from an iPhone or from Safari. Other browsers can't open them: on a Mac, first right-click the photo in Finder and choose **Quick Actions**, then **Convert Image**.
- **How large:** a file can have up to <<setting:file-limit>> as you send it, and all your files together up to <<setting:file-space>>. Images are converted when they arrive and are usually smaller after it: that size is what counts towards your space.
- **Add from another app:** with Scratchpad installed on Android, or from Chrome or Edge on a computer, choose it in the other app's share menu. What you share, photos and files included, becomes a new note.
- **See every file** in <<ui:accountNav.files>>, under <<ui:accountNav.title>>: which notes use it, and when one that no note uses is removed. To delete a file at once, take it out of its notes and choose <<ui:trash.forever>> there. No backup can bring it back.
- **Tick off tasks** in <<ui:editor.read>>: click a task's checkbox.
- **Go back** with <<ui:editor.history>>: pick a version and choose <<ui:history.restoreThis>>.
- **Delete** with <<ui:common.delete>>. The note stays in the <<ui:shell.trash>> for <<trash-days>> days, where you can restore it.

<!-- advanced -->

A note is markdown, kept exactly as written:

- `- [ ] item` is a task to do and `- [x] item` one that is done.
- `[[Note title]]` links to a note by its title or id, and `[[id|text]]` shows other words. Typing `[[` suggests notes.
- `![what it shows](/api/files/<id>)` is an image and `[name](/api/files/<id>)` any other file. What stands in the brackets shows under the image, and is all an agent reads of it, so say what it shows.
- Tables, strikethrough and web addresses work as on GitHub. HTML shows as text.
- A fenced block named after a component, such as `pad-view`, shows live.
- Four spaces or a tab put a line inside the list item above it.

Some markdown shows differently in <<ui:editor.read>> than in other apps. The note itself keeps every character:

- **Tabs in a quote** don't indent what follows. Use spaces after the `>`.
- **Code in a list item** is safest with its opening fence on a line of its own, indented with four spaces or a tab like the lines below it. With the fence beside the item's marker, a line of code such as `[name]: value` can be missing, because it reads as the address of a link.

Is one of these in your way, or is something else missing? [Open an issue](https://github.com/Levieber/my-scratchpad/issues) and say what you were writing.

Renaming a note can update the links to its old title: the app offers it, and `pad set --update-links` or `update_links` do it from outside.
