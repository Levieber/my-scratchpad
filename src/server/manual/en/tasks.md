---
title: Guide: tasks
summary: Keep to-dos as checklists in a note, or as notes on a board with dates.
---

**A few steps of one thing** fit in one note. Write each as a task and tick it off in <<ui:editor.read>>. Lists show how far each note is.

**Tasks with dates or stages** are better as a note each:

1. Give each the tag `task`, and in <<ui:properties.title>> a `status` (`todo`, `doing`, `done`) and a `due` date.
2. Search for the tag, choose the <<ui:views.layouts.board>> layout and group it by `status`. Drag a note to move it on.
3. In <<ui:properties.show>>, add `due`. Under <<ui:properties.highlights>>, colour the dates that have passed.
4. Keep it with <<ui:notes.saveView>>.

<!-- advanced -->

A task is a note with tags such as `task`, `status:todo` and `due:2026-12-20`. This note shows what is late and the board:

````markdown
```pad-stat
label = "Overdue"
query = "#task #due<today -#status:done"
```

```pad-view
query = "#task"
layout = "board"
group = "status:"
columns = ["todo", "doing", "done"]
properties = ["due"]

[groups.done]
latest = 5

[[highlight]]
when = "due<today"
tone = "danger"
label = "overdue"
```
````

A task that repeats is a template with `every:` and `next:`, as the `templates` page explains.
