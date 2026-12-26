---
title: Propriedades
summary: Dê a uma nota uma data, um número, um valor em dinheiro ou qualquer outro valor que você possa buscar, ordenar e somar.
english: "63efb421bbb9"
---

Abra uma nota e escolha <<ui:properties.title>>. Em <<ui:properties.add>>, dê um nome à propriedade e escolha o tipo: <<ui:properties.text>>, <<ui:properties.number>>, <<ui:properties.money>> ou <<ui:properties.date>>.

Para ver propriedades em uma lista, clique em <<ui:properties.show>>, acima dela, e escolha-as. Na tabela, cada uma é uma coluna. Em <<ui:properties.highlights>> você pode colorir valores, como uma data que já passou.

<<ui:sort.label>> ordena a lista por qualquer uma delas.

<!-- advanced -->

Uma propriedade é uma tag com nome e valor, `nome:valor`:

- uma data: `due:2026-12-20`
- um número: `pages:320`, `rating:4.5`
- dinheiro, o código da moeda e depois o valor: `amount:brl-42.50` é menos 42,50 BRL
- qualquer outra coisa é texto: `status:doing`, `author:borges`

Decimais levam ponto, nunca vírgula. As tags são guardadas em minúsculas. Quando uma nota tem a mesma propriedade duas vezes, as fórmulas leem a primeira.
