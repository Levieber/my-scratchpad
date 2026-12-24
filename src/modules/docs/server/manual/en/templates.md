---
title: Templates and recurring notes
summary: Start new notes from one you prepared, by hand or on a schedule.
---

Write the note you want to reuse, then choose <<ui:notes.makeTemplate>> in its menu. From then on it is listed under <<ui:shell.newFromTemplate>>.

A template can also make its notes by itself, such as a bill every month. Give it two <<ui:properties.title>>: `every`, how often, and `next`, the date of the first note. A line under its tags then says when the next one comes, with <<ui:recurring.createNow>> and <<ui:recurring.skipNext>>.

<!-- advanced -->

A template is a note tagged `kind:template`. A note made from it gets its title, body and tags, with these filled in: `{{date}}`, `{{time}}`, `{{datetime}}` and `{{title}}`. Anything else in braces stays as written.

A template with a `date:` property, or `{{date}}` in its title or text, gives each scheduled note the `date:` of its day.

A schedule is a template with these tags. The server makes the note once `next:` has come, then moves `next:` on:

- `every:monthly` is how often. It takes `daily`, `weekly`, `monthly`, `yearly`, or a number and a unit, as in `2w`.
- `next:2026-12-31` is the date of the next note.
- `until:2027-12-31` ends it.
- `into:bills` puts the notes under a page, by its id or title.
- `tz:america/sao_paulo` is the time zone of its dates.

When one of them can't be read, the note says why under its tags.
