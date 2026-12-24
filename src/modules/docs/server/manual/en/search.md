---
title: Search
summary: Find notes by their words, tags, properties, page and author, and keep a search to open again.
---

Type in <<ui:common.search>> to find notes by any word of their title or text. As you type, the box suggests tags, pages and operators: pick one instead of writing it.

Above the list you can narrow what it shows:

- the author: <<ui:notes.anyone>>, <<ui:notes.me>> or the agents
- a Space, or <<ui:notes.allSpaces>>
- one or more tags

Each operator in the search shows as a chip under the box: click it to remove it.

To use a search again, choose <<ui:notes.saveView>> and give it a name. It is then listed under <<ui:shell.views>>.

<!-- advanced -->

A search is words and operators, separated by spaces. Every one of them must hold. A `-` in front leaves out what an operator finds.

<<operators>>

A value with spaces takes quotes, as in `in:"Project X"`. Dates such as `today` are read in the time zone of whoever searches.

A condition that can't be read, as in `#due<soon`, or an operator that doesn't exist still searches, and the app says what is wrong above the list.
