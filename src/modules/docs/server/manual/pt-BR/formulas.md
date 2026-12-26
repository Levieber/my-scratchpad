---
title: Fórmulas e totais
summary: Some, conte e compare suas notas, como quanto você gastou no mês ou quantos dias faltam para um prazo.
english: "b8c2d5af1e28"
---

Uma lista de notas pode mostrar totais e valores calculados para cada nota.

1. Busque as notas, ou abra uma de suas <<ui:shell.views>>.
2. Clique em <<ui:properties.show>>, acima da lista, e abra <<ui:properties.totals>> ou <<ui:properties.formulas>>.
3. Escreva um por linha e escolha <<ui:properties.apply>>.

Um total conta todas as notas que a busca encontra, não só as que estão na tela. A tabela o mostra embaixo. O quadro também o mostra em cada coluna.

<!-- advanced -->

## Um total

Um total é uma linha `Nome = fórmula`. Um bloco `pad-view` recebe uma lista deles:

```toml
totals = ["Spent = abs(sum(amount))", "Average = round(avg(amount), 2)", "Bills = count()"]
```

`pad-total` mostra um como cartão, `pad-chart` como gráfico, e `pad-progress` como uma barra rumo a uma meta.

Com `group`, há um número para cada valor de uma propriedade (`group = "category:"`), ou para cada mês de uma data (`group = "month(date)"`).

Uma propriedade é lida nota por nota, então um total a coloca dentro de uma função: `sum(amount)`, nunca só `amount`. `sum`, `count` e as parecidas não podem ficar uma dentro da outra.

## Um valor para cada nota

Uma linha `nome = expressão`, em que o nome é uma só palavra. Ela aparece como coluna quando `properties` a lista, pode ordenar as notas, e um total pode somá-la:

```toml
formulas = ["days_left = days(today(), due)"]
properties = ["due", "days_left"]
sort = "days_left"
totals = ["Longest wait = max(days_left)"]
```

Ela lê as propriedades da nota, os valores digitados na nota (`pad-input`) e as outras fórmulas. Não pode ler a si mesma.

## Valores

- Números (`3`, `2.5`), texto entre aspas duplas, e datas.
- Dinheiro, como código da moeda e valor: `brl 10`, `usd 2.50`.
- Uma propriedade, pelo nome. Se tiver outros caracteres além de letras, dígitos e `_`, vai entre crases. Uma nota sem a propriedade conta como nada.
- `+ - * /`, parênteses, e as comparações `< <= > >= == !=`.

O dinheiro é exato e nunca é convertido. Uma soma com várias moedas dá um número para cada, e somar duas moedas é um erro. Para converter, digite a taxa em um `pad-input` e multiplique:

```toml
formulas = ['in_brl = if(currency(amount) == "usd", money("brl", number(amount) * usd_brl), amount)']
totals = ["Total = sum(in_brl)"]
```

## Funções

<<functions>>

## Destaques

Uma regra de destaque pode ser uma fórmula: comece o `when` com `=` e diga em `on` o valor que ela colore.

```toml
[[highlight]]
when = "= days_left < 3"
on = "days_left"
tone = "danger"
label = "soon"
```

## Um saldo

`running_sum` soma na ordem das notas, então cada uma mostra o saldo até ela. Uma fórmula para cada nota precisa de um `sort`, e um total agrupado por mês mostra o saldo no fim de cada um. Esta é uma conta dentro de uma nota, com entradas marcadas com `ledger`, `date:` e `amount:`:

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

## O passado

Toda mudança de uma nota é guardada, então uma fórmula pode ler o que uma propriedade já teve. As funções `history_` leem o passado de cada nota, e `history` o de uma só:

```toml
formulas = ["rise = percent(amount - history_first(amount), history_first(amount))"]
totals = ['Peak rent = history("Rent", "amount", max(value))']
```
