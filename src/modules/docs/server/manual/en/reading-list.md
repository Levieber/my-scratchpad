---
title: A reading list
summary: Track what you want to read, are reading and have read, with ratings and pages.
---

1. Make a page called Books. Add each book under it with <<ui:editor.subpage>>.
2. Tag each `book`. In <<ui:properties.title>>, give it a `status` (`want`, `reading`, `read`), its `pages` and, once read, a `finished` date and a `rating`.
3. Search for the tag and choose the <<ui:views.layouts.board>> layout, grouped by `status`.
4. Keep it with <<ui:notes.saveView>>.

What you think of a book goes in the text of its note. The same steps work for films, games or courses.

<!-- advanced -->

A book is a note with tags such as `book`, `status:read`, `pages:320`, `rating:4.5` and `finished:2026-11-02`. This note sums them up:

````markdown
```pad-row
[[items]]
type = "pad-stat"
label = "Reading"
query = "#book #status:reading"

[[items]]
type = "pad-progress"
label = "Books this year"
query = "#book #finished:this-year"
current = "Read = count()"
target = "24"
unit = "books"
```

```pad-chart
query = "#book #finished:this-year"
total = "Pages = sum(pages)"
group = "month:finished"
label = "Pages by month"
```

```pad-view
query = "#book #status:read"
layout = "table"
sort = "finished desc"
properties = ["finished", "rating", "pages"]
table_columns = []
totals = ["Average = round(avg(rating), 1)"]
```
````
