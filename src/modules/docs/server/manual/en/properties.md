---
title: Properties
summary: Give a note a date, a number, an amount of money or any other value you can search, sort and add up.
---

Open a note and choose <<ui:properties.title>>. Under <<ui:properties.add>>, name the property and pick its type: <<ui:properties.text>>, <<ui:properties.number>>, <<ui:properties.money>> or <<ui:properties.date>>.

To see properties in a list, click <<ui:properties.show>> above it and pick them. In a table each is a column. Under <<ui:properties.highlights>> you can colour values, such as a date that has passed.

<<ui:sort.label>> orders the list by any of them.

<!-- advanced -->

A property is a tag with a name and a value, `name:value`:

- a date: `due:2026-12-20`
- a number: `pages:320`, `rating:4.5`
- money, the currency code and then the amount: `amount:brl-42.50` is minus 42.50 BRL
- anything else is text: `status:doing`, `author:borges`

Decimals take a point, never a comma. Tags are kept in lower case. When a note has the same property twice, formulas read the first.
