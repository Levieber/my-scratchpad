# Formulas

What a formula can say, and every function, is the user's documentation: `src/modules/docs/server/manual/en/formulas.md`, served as `GET /api/docs/formulas`. This page has what a contributor needs besides.

The language is written once (`src/modules/formulas/domain/formula.ts`) and the server evaluates it: the PWA, `pad` and MCP show what `GET /api/totals` answers. It reaches neither the network nor the DOM and has no clock of its own (`today()` is the day the caller hands in), so it is safe on a shared page. It is versioned additively like the markdown dialect (`FORMULAS_VERSION`): a new function or operator gets the next version, and what exists never changes meaning.

## Limits that keep the server's work bounded

- An aggregate can't be inside another, `total` or `whole` inside an aggregate, nor a `total` inside another: one more search is the deepest a formula goes.
- `running_sum` can't be inside an aggregate, `whole`, `total` or another `running_sum`. For each note it needs a `sort`; as a total it takes no group but a month, since a prefix has no order.
- `history()` can't be inside an aggregate, `total` or another `history()`, and its expression can't read other searches or notes.
- The number `0` is the one number money may be added to: an empty `sum` is `0`, so a group with nothing on one side still reads.

## The API

`GET /api/totals` takes `total=<name>=<formula>`, `formula=<name>=<expression>` and `input=<name>=<value>`, each repeated, and `group=<prefix>:` or `group=month:<property>`. Its answer is in `/openapi.json`.

- A group's `key` is the tag's value, or the month as `YYYY-MM`; `null` holds the notes with none.
- A formula that doesn't read, or can't be evaluated, is `400 invalidFormula`. `formula` is the line at fault as it was sent, the one `message` names first, and `position` the character in it, from 0. When a formula fails because of one it reads, `message` names each in turn, the same names are in `within`, and `position` is where the first one reads the next.
- `GET /api/notes` takes the same `formula` and `input`, answers each note with `computed`, and orders every match by `sort=<formula name>` before the page is cut.
- `history("this", …)` needs the note holding the block, which the app and a shared page send as `this=<id>`. A saved view, `pad` and MCP have no such note, so there the note is named.
- `pad-progress` asks for `current`, `target` and `percent(current, target)` (`progressLines` in `src/modules/blocks/domain/components.ts`), so every client shows the same figures.
- A highlight rule written as a formula is worked out with the view's formulas, as a hidden `_hl<n>` for the rule in place `n`, so every client colours the same notes.

Relative dates are read in the request's `tz`, UTC without one. A block's own `tz` comes first, and also decides the day when its note is shared.

## Shared pages

`GET /api/shared/note` works out a block's formulas with the note's `pad-input` values as written. It answers each shown note's `computed` values and each total, never the formulas or inputs. The primary search and every `total("q", …)` read shared notes alone, before anything is added, so a note nobody shared never reaches a figure.

A history follows the same rule, without authors. `history()` of a note that isn't shared, or isn't there, is nothing rather than a count of 0, so a visitor can't tell which.
