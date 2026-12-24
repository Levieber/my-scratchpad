---
title: Pages and Spaces
summary: Keep notes under other notes, and group whole areas of your life or work in Spaces.
---

Any note can hold others, and is then a page. Open it and choose <<ui:editor.subpage>> to add a note under it. They are listed there under <<ui:editor.subpages>>, and in <<ui:shell.pages>> in the sidebar.

A Space is a top-level area, such as work or a house. Make one with <<ui:home.newSpace>> on the home page, then narrow any list to it.

A page can hold many small entries, such as expenses. Choose <<ui:notes.makeRecords>> in its menu to keep them out of everyday lists. Turn on <<ui:notes.includeRecords>> to list them too.

<!-- advanced -->

- A note's `parent_id` is the page it is under. `null` moves it to the top.
- `in:"Project X"` in a search finds the notes under a page, at any depth.
- A Space is a note tagged `kind:space`, and a page of records one tagged `kind:records`.
- A list leaves out the notes under a page of records unless it searches for something, asks for that page's notes or sends `records=true`. Totals always count them.
