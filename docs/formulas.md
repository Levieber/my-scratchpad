# Formulas

A view sums up its notes with totals the person writes (`Spent = abs(sum(amount))`, `Bills = count()`), reads values typed into its note (inputs) and computes a value for each note (formulas). The language is small and safe: no scripts, no names but properties, inputs, formulas and the functions below, nothing that reaches the network or the DOM, and no clock of its own (`today()` is the day the caller hands in), so it runs on shared pages. It is written once (`src/shared/formula.ts`) and the server evaluates it; the PWA, `pad` and MCP show what `GET /api/totals` answers.

The language is versioned additively like the markdown dialect (`FORMULAS_VERSION`, now 4): a new function or operator gets the next version, and what exists never changes meaning.

## A total

A total is a line `Name = formula`; without `Name =` the formula's own text is its name. A view keeps its totals in the option `totals` (a list of lines), a `pad-view` block in `totals = [...]`, a `pad-total` card in `total = "..."`, a `pad-progress` goal in `current = "..."` (its `target` is a value or a formula).

```toml
totals = ["Spent = abs(sum(amount))", "Average = round(avg(amount), 2)", "Bills = count()"]
```

Totals are computed over **every** note the search finds, never one page of them, and for each group when the view is grouped.

## Inputs

An input is a value typed into a note, never into a view: a `pad-input` block, which shows as a field in Read view. Its `kind` is `number`, `money`, `date` or `text`:

````toml
```pad-input
name = "usd_brl"
label = "USD → BRL"
kind = "number"
value = "5.40"
```
````

Every `pad-view` and `pad-total` of that note reads it by `name`, as a number, money (`usd 10`), a date or text; an empty one reads as nothing. Editing the field rewrites the block's `value` in the note (`src/shared/block-inputs.ts`): an ordinary save, so the note keeps its history and an agent sees the value. A shared page computes with the value but shows no field. Conversion rates are typed, never fetched: nothing here makes a network call.

Several inputs on one line are items of a `pad-row`, each with `type = "pad-input"` (its `kind` says what it holds):

````toml
```pad-row
[[items]]
type = "pad-input"
name = "usd_brl"
label = "USD → BRL"
kind = "number"
value = "5.40"

[[items]]
type = "pad-input"
name = "alert"
label = "Alert above"
kind = "money"
value = "brl 300"
```
````

The API has no notes of this kind: it takes the values a caller hands in as `input=name=value`, typed by what the value looks like.

## Formulas for each note

A formula for each note is a line `name = expression` (the name one word) in `options.formulas`, or `formulas = [...]` in a block: `days_left = days(today(), due)`, or

```toml
formulas = [
  'amount_brl = if(currency(amount) == "usd", money("brl", number(amount) * usd_brl), amount)',
]
totals = ["Total in BRL = sum(amount_brl)"]
```

It is worked out for every note, reading the note's properties, the note's inputs and the formulas before or after it (never itself: a loop is an error naming it, `a → b → a`; a name can't be an input's or another formula's). A name resolves as a formula, then an input, then a property. A formula shows as a column or a card value when the view's `properties` names it, can be sorted on (`sort=days_left` over every match, notes with nothing last) and a total can aggregate it (`sum(amount_brl)`). It can't use `sum`, `count` and the like over other notes, except through `total("q", x, match: "p")`, which for a note keeps the other search's notes whose `p` equals this note's.

## Highlighting by a formula

A highlight rule whose `when` starts with `=` is a condition written as a formula, with `on` naming the property or formula whose value it colours:

```toml
[[highlight]]
when = "= amount_brl > alert"
on = "amount_brl"
tone = "danger"
label = "Over the alert"
```

The condition reads the note's formulas and inputs like any formula. The server works it out with the view's formulas (as a hidden `_hl<n>` formula for each such rule, `n` being the rule's place), so every client colours the same notes, and a shared page gets the answer, never the formula.

## Values

- Numbers (`3`, `2.5`), text in double quotes, dates (`2026-12-31`, read from properties).
- Money: a currency code and an amount, `brl 10`, `usd 2.50`. Money is counted in whole minor units of its currency (ISO 4217 exponents: `jpy` has none, `kwd` three), so sums are exact and never drift.
- Properties: a name reads the note's first tag `name:<value>` (`amount` reads `amount:brl-42.50`). A name outside the usual letters, digits and `_` goes in backticks: `` `due-date` ``. A note without the property gives nothing, which aggregates skip.
- Operators `+ - * /`, parentheses, unary `-`, and the comparisons `< <= > >= == !=`, which give a condition. Dividing by zero gives nothing.

Money never converts. `sum(amount)` over notes in several currencies answers one figure per currency (`R$ -1.240,00 · US$ 35,00`); adding or subtracting two currencies (`brl 1 + usd 1`) is an error. The number `0` is the one number money may be added to or subtracted from (an empty `sum` is `0`, so `total("#budget", sum(limit)) + sum(amount)` still reads for a group with no budget). Money times or divided by a number stays money; money divided by money of one currency is a number; a date minus a date is days.

## Functions

A property is read note by note, so it appears inside an aggregate: `sum(amount)`, never `amount` alone.

| Function                       | Gives                                                                                                                                                                                                                   |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sum(x)`                       | the sum of `x` over the notes (0 when none); per currency for money                                                                                                                                                     |
| `avg(x)`                       | the average, rounded to the minor unit for money; nothing when none                                                                                                                                                     |
| `min(x)`, `max(x)`             | the least or greatest number, money of one currency, or date                                                                                                                                                            |
| `count()`, `count(c)`          | the notes, or those where the condition `c` holds                                                                                                                                                                       |
| `round(x, n)`                  | `x` to `n` decimals (money to a multiple of its minor unit's step)                                                                                                                                                      |
| `abs(x)`                       | the absolute value                                                                                                                                                                                                      |
| `if(c, a, b)`                  | `a` where `c` holds, else `b` (nothing without `b`), for filtering inside an aggregate                                                                                                                                  |
| `percent(a, b)`                | `a / b * 100`, a share (0 when `a` is an empty sum and `b` is money); money by a plain number is an error: write both with their currency                                                                               |
| `running_sum(x)`, `(x, start)` | the sum of `x` up to here, in order, from `start` ([Running totals](#running-totals))                                                                                                                                   |
| `whole(x)`                     | `x` over every note of the search, whichever group: `percent(sum(amount), whole(sum(amount)))`                                                                                                                          |
| `total("q", x)`                | `x` over another search `q`, written as text                                                                                                                                                                            |
| `total("q", x, match: "p")`    | the same, keeping the notes whose property `p` equals the current group's value                                                                                                                                         |
| `currency(m)`                  | the currency code of money of one currency, as text                                                                                                                                                                     |
| `number(m)`                    | money as a number of whole currency units, a number as it is                                                                                                                                                            |
| `money("brl", n)`              | the number `n` as money of that currency                                                                                                                                                                                |
| `today()`                      | the day, in the request's `tz` (a block's own `tz` first)                                                                                                                                                               |
| `date("2026-12-31")`           | a day written as text                                                                                                                                                                                                   |
| `days(a, b)`                   | the days from date `a` to date `b` (negative when `b` is earlier)                                                                                                                                                       |
| `months(a, b)`                 | whole months from `a` to `b`                                                                                                                                                                                            |
| `sqrt(x)`, `pow(x, n)`         | square root (nothing for a negative) and power                                                                                                                                                                          |
| `iferror(x, fallback)`         | `x`, or `fallback` when `x` can't be calculated (two currencies added)                                                                                                                                                  |
| `periods(rate, start, goal)`   | periods of growth at `rate` (`0.05` is 5%) for `start` to reach `goal`                                                                                                                                                  |
| `contains(a, b)`, `same(a, b)` | whether text `a` has `b` in it, or equals it, ignoring case                                                                                                                                                             |
| `next(date, "monthly")`        | the first date on or after today in a recurring series from `date` (`daily`, `weekly`, `monthly`, `yearly`, `3d`, `2w`, `6m`, `2y`; the math of `src/shared/recurrence.ts`, which a schedule that creates notes shares) |

`sum(if(amount < brl 0, amount))` totals only the expenses. An aggregate can't be inside another, nor can `total` or `whole` be inside an aggregate, and a `total` can't be inside another `total`: the nesting is capped at one search so a formula can't make the server do unbounded work.

### Another search, and `match`

`total("#budget", sum(limit), match: "category")` inside a view grouped by `category:` reads the notes of `#budget` whose `category:` equals the group, so one grouped table shows budget against actual: `Left = total("#budget", sum(limit), match: "category") + sum(amount)`. In a month grouping (`month:date`), `match` compares the month of that date property with the group's `YYYY-MM`. For the overall total (not inside a group) `match` keeps every note of the other search. The other search stays in the same Space and time zone as the view. Both searches read live notes only; on a shared page, shared notes only (below).

## Running totals

`running_sum(x)` is a sum that keeps going: an account's balance after each entry, net worth by month, pages read so far. A second argument is what it starts from (`running_sum(amount, brl 5000)`, or an input: `running_sum(amount, opening)`); it adds to its own currency alone, and money keeps its currencies apart as `sum` does.

**As a formula for each note** (`balance = running_sum(amount)`), it adds every note of the search in ascending order of the list's sort, ties in the order the notes were made, whichever way the list shows them: newest first is the same balances backwards, and a later page carries on from the earlier ones. Each note shows the balance of its own currency (one without a value shows the balance so far). A note without the sort property has no place in the order and no figure. Without a sort, or sorted by a running formula itself, the request is `400 invalidFormula`; `GET /api/totals` takes the same `sort` for a total that reads such a formula (`min(balance)`).

**As a total**, grouped by month, each group holds everything up to the end of its month, whichever month is listed first; the notes with no date have no figure and are left out of the overall one, which is the latest balance. Without a group it is the start plus every value: the current balance. A group by prefix has no order, so it is `400 invalidFormula`. It can't be inside an aggregate, `whole()`, `total()` or another `running_sum()`.

### An account in a note

A balance card, the balance month by month, and the ledger. Each entry is a note tagged `ledger` with `date:` and `amount:` (`date:2026-12-15`, `amount:brl-1380.00`):

````toml
```pad-total
query = "#ledger"
total = "Balance = running_sum(amount, brl 5000)"
```

```pad-chart
query = "#ledger"
total = "Balance = running_sum(amount, brl 5000)"
group = "month:date"
kind = "line"
```

```pad-view v2
query = "#ledger"
layout = "table"
sort = "date desc"
formulas = ["balance = running_sum(amount, brl 5000)"]
properties = ["date", "amount", "balance"]
table_columns = []
table_narrow = "stacked"
```
````

The card counts every entry, those dated ahead too; `query = "#ledger #date<=today"` stops at today.

## History

A note keeps its past (`note_revisions`), so a formula can read what a property held before, without keeping a second note for it. A history is the property's changes as `GET /api/notes/{id}/properties/{name}/history` lists them, oldest first, without the rows where the value was cleared: a revision that leaves the value as it was adds nothing (a schedule moving `next:` on changes no other property's history).

**Of each note**, in a formula for each note or inside an aggregate. The first argument is a property's name, so a formula or input of that name doesn't stand in for it:

| Function              | Gives                                                                             |
| --------------------- | --------------------------------------------------------------------------------- |
| `history_first(p)`    | the first value `p` was given (nothing if never set)                              |
| `history_prev(p)`     | the last value `p` held that differs from today's (nothing if it never changed)   |
| `history_count(p)`    | how many entries `p`'s history has (0 if never set)                               |
| `history_distinct(p)` | how many different values `p` has held, as written (1, 2, 1 is 2; 0 if never set) |
| `history_at(p, date)` | the value of `p` at the end of `date` (nothing before it was set, or cleared)     |

`date` is a date (`today() - 30`, a date property), one written as text (`"2026-01-31"`), or days from today (`"-365d"`, `"today"`). A revision's day, like `today()`, is read in the request's `tz`.

**Of one note**, `history("note", "prop", expr)` is `expr` over that note's entries, each a row with `value`, `delta` (from the entry before, as the history lists it; nothing after a clear) and `date`: `history("Rent", "amount", max(value))`, `history("Rent", "amount", count())`. The note is `"this"`, an id or an exact title in any case, as a `pad-history` block's `from`. `"this"` is the note holding the block, which the app and a shared page send as `this=<id>`; a saved view's own totals, `pad` and MCP have no such note, so they name it. A title two notes share, or one no note has, is `400 invalidFormula`. `history()` can't be inside an aggregate, `total()` or another `history()`, and its expression can't use `total()`, `whole()`, `running_sum()` or the per-note history functions.

```toml
formulas = ["rise = percent(amount - history_first(amount), history_first(amount))"]
totals = ["Peak rent = history(\"Rent\", \"amount\", max(value))"]
```

Money keeps its minor units and its currency: `max(value)` over entries in two currencies is an error, `sum(value)` one figure for each.

## Beyond money

Nothing in the language is about money: numbers, dates and text work the same way. Tasks tagged `#task` with `project:`, `hours:` and `status:` properties, grouped by `project:`, answer how much time went where and how far along each project is:

```toml
totals = [
  "Hours = sum(hours)",
  "Done = percent(count(status == \"done\"), count())",
  "Share of time = percent(sum(hours), whole(sum(hours)))",
]
```

The same shapes fit pages read per month (`group = "month(finished)"`), the next due date of a group (`min(due)`), or the average rating of what was watched.

## Groups

`group` is a tag prefix ending in `:` (one group per value, A to Z) or `month:<date property>` (one group per month as `YYYY-MM`, newest first); notes with none are a group with key `null` ("No date" by month, "No group" by prefix). A view groups this way with `groupBy`: `{ "by": "prefix", "prefix": "category:" }` or `{ "by": "month", "property": "date" }` (`hideNone` leaves out the notes with none), and a `pad-view` block with `group = "category:"` or `group = "month(date)"`.

## Where totals show

- **A table**: a footer row with the totals over every note of the search.
- **A board or Sections**: each column's or section's heading, and the overall above them. Groups by prefix or month have their own figures; a grouping by tags or by checklist has only the overall.
- **A `pad-view` block** in a note: the same, from the block's `totals` or its saved view's.
- **A `pad-total` card**: one total, with a figure for each group when it names a `group`.
- **A `pad-chart`**: bars or a line over the groups of one total (`query`, `total`, `group`), one chart for each currency, never converted; a figure that is a date or a text draws nothing. With `property` instead, it charts a note's property history.
- **A `pad-progress` bar**: `current` against `target` (`5000`, `brl 5000`, or `total("#budget", sum(limit))`), with both values and the percentage. A client asks `GET /api/totals` for `current`, `target` and `percent(current, target)` (`progressLines` in `src/shared/components.ts`), so every client shows the same figures; money keeps its currency, and two currencies are `400 invalidFormula` like any total.

## The API

`GET /api/totals?q=&total=<name>=<formula>&group=<prefix>|month:<property>&formula=<name>=<expression>&input=<name>=<value>&tz=` (`total`, `formula` and `input` repeat) answers

```json
{
  "by": "month",
  "totals": [
    {
      "name": "Spent",
      "value": { "type": "money", "amounts": [{ "currency": "brl", "amount": "1240.00" }] }
    }
  ],
  "groups": [{ "key": "2026-12", "totals": [] }]
}
```

`by` (`prefix` or `month`) says how the groups were made, and is absent without `group`. A value is `number`, `money` (one `{ currency, amount }` per currency, `amount` an exact decimal text), `date`, `text` or `none`. A formula that doesn't read, or can't be evaluated (two currencies added), is `400 invalidFormula` whose `position` is the character in the line the fault is at; an editor underlines it. That line is the one `message` names first: when a total or a formula fails because of a formula it reads, `message` names each in turn (`Most: fees: …`, the same names as a list in `within`) and `position` is where the first one reads the next. `pad totals` and the MCP tool `scratchpad_totals` return the same.

`GET /api/notes` takes the same `formula` and `input` parameters and answers each note with `computed: { name: <value> }`; `sort=<formula name>` orders every match by it before the page is cut. `pad ls` and `pad totals` take `--formula` and `--input`, and `pad ls @view` brings the saved view's own `formulas` along; `scratchpad_search` and `scratchpad_totals` take `formula` and `input`.

## Time zones

Relative dates in a search (`today`, `7d`, `this-month`) are read in the reader's zone (`tz`, UTC without one). A `pad-view` or `pad-total` block can fix it with `tz = "America/Sao_Paulo"`, so the owner and a visitor of a shared page see the same period; the block's `tz` also decides the day for the block's `POST /api/notes/:id/share` embeds. Without `tz`, a block keeps using the reader's zone.

## Shared pages

`GET /api/shared/:token` computes a block's formulas with the note's `pad-input` values as written (a visitor can't change an input, and doesn't see the fields: the page carries the values), gives each shown note its `computed` values without the formulas or inputs themselves, and computes a block's totals and each `pad-total` on the server, reading only notes that are shared themselves: the primary search and every `total("q", …)` restrict their candidates to shared notes before anything is added, so a note nobody shared never reaches a figure or a ratio, and a visitor learns nothing from one.

A history is read under the same rule. The per-note functions read the past of the shared notes alone, without authors. `history()` of a note that isn't shared, or isn't there, is nothing (not a count of 0), so a visitor can't tell which; the formula that names it stays out of the body.
