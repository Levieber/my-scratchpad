# Formulas

A view sums up its notes with totals the person writes: `Spent = abs(sum(amount))`, `Bills = count()`. The language is small and safe: no scripts, no names but properties and the functions below, nothing that reaches the network, the DOM or the clock, so it runs on shared pages. It is written once (`src/shared/formula.ts`) and the server evaluates it; the PWA, `pad` and MCP show what `GET /api/totals` answers.

The language is versioned additively like the markdown dialect (`FORMULAS_VERSION`, now 1): a new function or operator gets the next version, and what exists never changes meaning.

## A total

A total is a line `Name = formula`; without `Name =` the formula's own text is its name. A view keeps its totals in the option `totals` (a list of lines), a `pad-view` block in `totals = [...]`, a `pad-total` card in `total = "..."`.

```toml
totals = ["Spent = abs(sum(amount))", "Average = round(avg(amount), 2)", "Bills = count()"]
```

Totals are computed over **every** note the search finds, never one page of them, and for each group when the view is grouped.

## Values

- Numbers (`3`, `2.5`), text in double quotes, dates (`2026-12-31`, read from properties).
- Money: a currency code and an amount, `brl 10`, `usd 2.50`. Money is counted in whole minor units of its currency (ISO 4217 exponents: `jpy` has none, `kwd` three), so sums are exact and never drift.
- Properties: a name reads the note's first tag `name:<value>` (`amount` reads `amount:brl-42.50`). A name outside the usual letters, digits and `_` goes in backticks: `` `due-date` ``. A note without the property gives nothing, which aggregates skip.
- Operators `+ - * /`, parentheses, unary `-`, and the comparisons `< <= > >= == !=`, which give a condition. Dividing by zero gives nothing.

Money never converts. `sum(amount)` over notes in several currencies answers one figure per currency (`R$ -1.240,00 · US$ 35,00`); adding or subtracting two currencies (`brl 1 + usd 1`) is an error. The number `0` is the one number money may be added to or subtracted from (an empty `sum` is `0`, so `total("#budget", sum(limit)) + sum(amount)` still reads for a group with no budget). Money times or divided by a number stays money; money divided by money of one currency is a number; a date minus a date is days.

## Functions

A property is read note by note, so it appears inside an aggregate: `sum(amount)`, never `amount` alone.

| Function                    | Gives                                                                                          |
| --------------------------- | ---------------------------------------------------------------------------------------------- |
| `sum(x)`                    | the sum of `x` over the notes (0 when none); per currency for money                            |
| `avg(x)`                    | the average, rounded to the minor unit for money; nothing when none                            |
| `min(x)`, `max(x)`          | the least or greatest number, money of one currency, or date                                   |
| `count()`, `count(c)`       | the notes, or those where the condition `c` holds                                              |
| `round(x, n)`               | `x` to `n` decimals (money to a multiple of its minor unit's step)                             |
| `abs(x)`                    | the absolute value                                                                             |
| `if(c, a, b)`               | `a` where `c` holds, else `b` (nothing without `b`), for filtering inside an aggregate         |
| `percent(a, b)`             | `a / b * 100`, a share                                                                         |
| `whole(x)`                  | `x` over every note of the search, whichever group: `percent(sum(amount), whole(sum(amount)))` |
| `total("q", x)`             | `x` over another search `q`, written as text                                                   |
| `total("q", x, match: "p")` | the same, keeping the notes whose property `p` equals the current group's value                |

`sum(if(amount < brl 0, amount))` totals only the expenses. An aggregate can't be inside another, nor can `total` or `whole` be inside an aggregate, and a `total` can't be inside another `total`: the nesting is capped at one search so a formula can't make the server do unbounded work.

### Another search, and `match`

`total("#budget", sum(limit), match: "category")` inside a view grouped by `category:` reads the notes of `#budget` whose `category:` equals the group, so one grouped table shows budget against actual: `Left = total("#budget", sum(limit), match: "category") + sum(amount)`. In a month grouping (`month:date`), `match` compares the month of that date property with the group's `YYYY-MM`. For the overall total (not inside a group) `match` keeps every note of the other search. The other search stays in the same Space and time zone as the view. Both searches read live notes only; on a shared page, shared notes only (below).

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

`group` is a tag prefix ending in `:` (one group per value, A to Z) or `month:<date property>` (one group per month as `YYYY-MM`, newest first); notes with none are a group with key `null` ("No date"). A view groups this way with `groupBy`: `{ "by": "prefix", "prefix": "category:" }` or `{ "by": "month", "property": "date" }` (`hideNone` leaves out the notes with none), and a `pad-view` block with `group = "category:"` or `group = "month(date)"`.

## Where totals show

- **A table**: a footer row with the totals over every note of the search.
- **A board or Sections**: each column's or section's heading, and the overall above them. Groups by prefix or month have their own figures; a grouping by tags or by checklist has only the overall.
- **A `pad-view` block** in a note: the same, from the block's `totals` or its saved view's.
- **A `pad-total` card**: one total, with a figure for each group when it names a `group`.

## The API

`GET /api/totals?q=&total=<name>=<formula>&group=<prefix>|month:<property>&tz=` (`total` repeats) answers

```json
{
  "totals": [
    {
      "name": "Spent",
      "value": { "type": "money", "amounts": [{ "currency": "brl", "amount": "1240.00" }] }
    }
  ],
  "groups": [{ "key": "2026-12", "totals": [] }]
}
```

A value is `number`, `money` (one `{ currency, amount }` per currency, `amount` an exact decimal text), `date`, `text` or `none`. A formula that doesn't read, or can't be evaluated (two currencies added), is `400 invalidFormula` whose `position` is the character in the line the fault is at; an editor underlines it. `pad totals` and the MCP tool `scratchpad_totals` return the same.

## Time zones

Relative dates in a search (`today`, `7d`, `this-month`) are read in the reader's zone (`tz`, UTC without one). A `pad-view` or `pad-total` block can fix it with `tz = "America/Sao_Paulo"`, so the owner and a visitor of a shared page see the same period; the block's `tz` also decides the day for the block's `POST /api/notes/:id/share` embeds. Without `tz`, a block keeps using the reader's zone.

## Shared pages

`GET /api/shared/:token` computes a block's totals and each `pad-total` on the server, reading only notes that are shared themselves: the primary search and every `total("q", …)` restrict their candidates to shared notes before anything is added, so a note nobody shared never reaches a figure or a ratio, and a visitor learns nothing from one.
