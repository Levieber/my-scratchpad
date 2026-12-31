---
title: Finanças
summary: Registre o que você gasta e ganha, defina orçamentos e confira suas contas com as do banco.
english: "656c7fc31573"
---

1. Crie uma página chamada Money e escolha <<ui:notes.makeRecords>> no menu dela, para que as entradas fiquem fora das listas do dia a dia.
2. Nela, adicione um formulário com <<ui:write.insertForm>>. Cada envio adiciona uma entrada sob a página.
3. Busque as entradas, escolha o layout <<ui:views.layouts.table>> e marque `date`, `category` e `amount` em <<ui:properties.show>>.
4. Em <<ui:properties.totals>>, escreva `Balance = sum(amount)`.
5. Guarde com <<ui:notes.saveView>>.

Uma despesa tem valor negativo e uma receita, positivo, então a soma é o que sobra.

<!-- advanced -->

Nada aqui é exclusivo de dinheiro: são notas, tags, formulários e totais.

## Entradas e categorias

Uma entrada é uma nota com a tag `entry`, e `date:2026-12-05`, `amount:brl-42.50`, `category:food` e `account:checking`. Este formulário as escreve:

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

## Orçamentos

Um orçamento é uma nota para cada categoria, com `budget`, `category:food` e `limit:brl800`. As despesas são negativas, então somá-las ao limite dá o que resta:

````markdown
```pad-total
label = "Left this month"
query = "#entry #date:this-month -#transfer -#kind:template"
total = 'Left = total("#budget", sum(limit), match: "category") + sum(amount)'
group = "category:"
```
````

## Transferências e divisões

- **Uma transferência** entre suas contas são duas entradas com a tag `transfer`: uma negativa na conta de onde sai e uma positiva na outra. Uma busca por gastos as deixa de fora com `-#transfer`. O saldo de uma conta as inclui.
- **Uma compra em várias categorias** é uma entrada para cada parte, todas com o mesmo valor em `receipt:`, então `#receipt:2026-12-05-market` encontra a compra inteira.

## Entradas recorrentes

Um aluguel ou uma assinatura é um modelo com `kind:template`, `every:monthly`, `next:2027-01-05` e `into:money`, além das tags da entrada. Dê ao modelo também um `date:`: cada entrada que ele cria recebe então a data do seu próprio dia.

O modelo tem as tags da entrada, então uma busca por `#entry` também o encontra, e um total o contaria como dinheiro gasto. Deixe-o de fora com `-#kind:template`, como fazem as buscas desta página.

## Moedas

Valores em moedas diferentes nunca são somados. Para vê-los em uma só, digite a taxa e converta:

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

## Conferindo uma conta

Marque uma entrada com `cleared` quando ela aparecer no extrato do banco. Quando a diferença é zero, a conta bate, e a lista abaixo mostra o que o banco ainda não viu:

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
