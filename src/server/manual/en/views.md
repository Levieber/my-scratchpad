---
title: Views and layouts
summary: Keep a search with the way it is shown, as a list, a table, a board and more.
---

Search for the notes you want and pick a layout above the list: <<layouts>>.

- **On a board**, drag a note to another column to change it.
- **Columns** come from a property, from tags, from how far each checklist is, or from the month of a date.
- <<ui:properties.show>> picks what each note shows, and <<ui:sort.label>> its order.

<<ui:notes.saveView>> keeps all of it under a name, in <<ui:shell.views>>. The menu of a view changes its search, copies it or deletes it.

<!-- advanced -->

A saved view is a `query`, a `layout` and `options`. A layout of `null` leaves the choice to each device.

The options do what the fields of a `pad-view` block do, under names of their own: `group` is `groupBy`, `table_columns` is `tableColumns`, and `sort` is `{ "by": "due", "desc": true }`. The API's description (`/openapi.json`) has them all. To change a view, send only the options that change.

To show a saved view inside a note, name it in a block:

````markdown
```pad-view
view = "Reading list"
```
````
