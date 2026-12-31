---
title: Finances
summary: Record what you spend and earn, set budgets, and check your accounts against the bank's.
---

1. Make a page called Money and choose <<ui:notes.makeRecords>> in its menu, so its entries stay out of everyday lists.
2. In it, add a form with <<ui:write.insertForm>>. Each time you send it, it adds an entry under the page.
3. Search for the entries, choose the <<ui:views.layouts.table>> layout, and pick `date`, `category` and `amount` in <<ui:properties.show>>.
4. Under <<ui:properties.totals>>, write `Balance = sum(amount)`.
5. Keep it with <<ui:notes.saveView>>.

An expense has a negative amount and an income a positive one, so their sum is what is left.

<!-- advanced -->

Nothing here is special to money: it is made of notes, tags, forms and totals.

## Entries and categories

An entry is a note tagged `entry`, with `date:2026-12-05`, `amount:brl-42.50`, `category:food` and `account:checking`. This form writes them:

````markdown
```pad-form
into = "this"
tags = ["entry"]
title = "what"

[[field]]
name = "what"
label = "What"
type = "text"
required = true

[[field]]
name = "amount"
label = "Amount (minus for an expense)"
type = "money"
currency = "brl"
required = true

[[field]]
name = "date"
label = "Date"
type = "date"
default = "today"

[[field]]
name = "category"
label = "Category"
type = "choice"
choices = ["food", "home", "transport", "salary"]

[[field]]
name = "account"
label = "Account"
type = "choice"
choices = ["checking", "savings"]
```
````

## Budgets

A budget is a note for each category, tagged `budget`, `category:food` and `limit:brl800`. Expenses are negative, so adding them to the limit gives what is left:

````markdown
```pad-total
label = "Left this month"
query = "#entry #date:this-month -#transfer -#kind:template"
total = 'Left = total("#budget", sum(limit), match: "category") + sum(amount)'
group = "category:"
```
````

## Transfers and splits

- **A transfer** between your accounts is two entries tagged `transfer`: a negative one in the account it leaves and a positive one in the other. A search for spending leaves them out with `-#transfer`. An account's balance counts them.
- **A purchase in several categories** is one entry for each part, all with the same `receipt:` value, so `#receipt:2026-12-05-market` finds the whole of it.

## Recurring entries

A rent or a subscription is a template tagged `kind:template`, `every:monthly`, `next:2027-01-05` and `into:money`, besides the tags of its entry. Give the template a `date:` as well: each entry it makes then gets the date of its own day.

The template has the entry's tags, so a search for `#entry` finds it too, and a total would count it as money spent. Leave it out with `-#kind:template`, as the searches on this page do.

## Currencies

Amounts in different currencies are never added together. To see them in one, type the rate and convert:

````markdown
```pad-input
name = "usd_brl"
label = "USD → BRL"
kind = "number"
value = "5.40"
```

```pad-view
query = "#entry #date:this-month -#transfer -#kind:template"
layout = "table"
sort = "date desc"
formulas = ['in_brl = if(currency(amount) == "usd", money("brl", number(amount) * usd_brl), amount)']
properties = ["date", "category", "amount", "in_brl"]
table_columns = []
totals = ["Balance = sum(in_brl)"]
```
````

## Checking an account

Tag an entry `cleared` once it shows on the bank's statement. When the difference is zero, the account agrees, and the list below shows what the bank hasn't seen yet:

````markdown
```pad-input
name = "statement"
label = "Balance on the statement"
kind = "money"
value = "brl 1500"
```

```pad-total
label = "Difference"
query = "#entry #account:checking #cleared -#kind:template"
total = "Difference = sum(amount) - statement"
```

```pad-view
query = "#entry #account:checking -#cleared -#kind:template"
layout = "table"
sort = "date"
properties = ["date", "amount"]
```
````
