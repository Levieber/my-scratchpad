---
title: Formulas and totals
summary: Add up, count and compare your notes, such as what you spent this month or the days left until something is due.
---

A list of notes can show totals and values worked out for each note.

1. Search for the notes, or open one of your <<ui:shell.views>>.
2. Click <<ui:properties.show>>, above the list, and open <<ui:properties.totals>> or <<ui:properties.formulas>>.
3. Write one per line, then choose <<ui:properties.apply>>.

A total counts every note the search finds, not only those on the screen. A table shows it at the bottom. A board shows it for each column as well.

<!-- advanced -->

## A total

A total is a line `Name = formula`. A `pad-view` block takes a list of them:

```toml
totals = ["Spent = abs(sum(amount))", "Average = round(avg(amount), 2)", "Bills = count()"]
```

`pad-total` shows one as a card, `pad-chart` as a chart, and `pad-progress` as a bar towards a goal.

With `group`, there is a figure for each value of a property (`group = "category:"`), or for each month of a date (`group = "month(date)"`).

A property is read note by note, so a total puts it inside a function: `sum(amount)`, never `amount` alone. `sum`, `count` and the like can't be inside one another.

## A value for each note

A line `name = expression`, where the name is one word. It shows as a column when `properties` lists it, can order the notes, and a total can add it up:

```toml
formulas = ["days_left = days(today(), due)"]
properties = ["due", "days_left"]
sort = "days_left"
totals = ["Longest wait = max(days_left)"]
```

It reads the note's properties, the values typed into the note (`pad-input`) and the other formulas. It can't read itself.

## Values

- Numbers (`3`, `2.5`), text in double quotes, and dates.
- Money, as a currency code and an amount: `brl 10`, `usd 2.50`.
- A property, by its name. One with other characters than letters, digits and `_` goes in backticks. A note without the property counts as nothing.
- `+ - * /`, parentheses, and the comparisons `< <= > >= == !=`.

Money is exact and never converted. A sum over several currencies gives one figure for each, and adding two currencies is an error. To convert, type the rate in a `pad-input` and multiply:

```toml
formulas = ['in_brl = if(currency(amount) == "usd", money("brl", number(amount) * usd_brl), amount)']
totals = ["Total = sum(in_brl)"]
```

## Functions

<<functions>>

## Highlighting

A highlight rule can be a formula: start `when` with `=`, and name in `on` the value it colours.

```toml
[[highlight]]
when = "= days_left < 3"
on = "days_left"
tone = "danger"
label = "soon"
```

## A balance

`running_sum` adds in the order of the notes, so each one shows the balance up to it. A formula for each note needs a `sort`, and a total grouped by month shows the balance at the end of each. This is an account in a note, with entries tagged `ledger`, `date:` and `amount:`:

````markdown
```pad-total
query = "#ledger"
total = "Balance = running_sum(amount, brl 5000)"
```

```pad-view
query = "#ledger"
layout = "table"
sort = "date desc"
formulas = ["balance = running_sum(amount, brl 5000)"]
properties = ["date", "amount", "balance"]
table_narrow = "stacked"
```
````

## The past

Every change of a note is kept, so a formula can read what a property held before. The `history_` functions read each note's own past, and `history` that of one note:

```toml
formulas = ["rise = percent(amount - history_first(amount), history_first(amount))"]
totals = ['Peak rent = history("Rent", "amount", max(value))']
```
