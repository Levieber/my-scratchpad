---
title: Modelos e notas recorrentes
summary: Comece novas notas a partir de uma que você preparou, à mão ou em datas marcadas.
english: "fb6c1785b81d"
---

Escreva a nota que você quer reutilizar e escolha <<ui:notes.makeTemplate>> no menu dela. A partir daí, ela aparece em <<ui:shell.newFromTemplate>>.

Um modelo também pode criar suas notas sozinho, como uma conta todo mês. Dê a ele duas <<ui:properties.title>>: `every`, de quanto em quanto tempo, e `next`, a data da primeira nota. Uma linha sob as tags passa a dizer quando vem a próxima, com <<ui:recurring.createNow>> e <<ui:recurring.skipNext>>.

<!-- advanced -->

Um modelo é uma nota com a tag `kind:template`. Uma nota criada a partir dele recebe seu título, corpo e tags, com isto preenchido: `{{date}}`, `{{time}}`, `{{datetime}}` e `{{title}}`. Qualquer outra coisa entre chaves fica como está.

Um modelo com a propriedade `date:`, ou com `{{date}}` no título ou no texto, dá a cada nota da recorrência o `date:` do seu dia.

Uma recorrência é um modelo com estas tags. O servidor cria a nota quando chega a data de `next:`, e então avança o `next:`:

- `every:monthly` diz de quanto em quanto tempo. Aceita `daily`, `weekly`, `monthly`, `yearly`, ou um número e uma unidade, como em `2w`.
- `next:2026-12-31` é a data da próxima nota.
- `until:2027-12-31` a encerra.
- `into:bills` põe as notas sob uma página, pelo id ou título.
- `tz:america/sao_paulo` é o fuso horário das datas.

Quando não dá para ler uma delas, a nota diz o motivo abaixo das tags.
