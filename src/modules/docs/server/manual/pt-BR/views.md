---
title: Visualizações e layouts
summary: Guarde uma busca com o jeito como ela é mostrada, em lista, tabela, quadro e outros.
english: "f4cd76e4fb22"
---

Busque as notas que você quer e escolha um layout acima da lista: <<layouts>>.

- **No quadro**, arraste uma nota para outra coluna para mudá-la.
- **As colunas** vêm de uma propriedade, de tags, do andamento de cada lista de tarefas, ou do mês de uma data.
- <<ui:properties.show>> escolhe o que cada nota mostra, e <<ui:sort.label>> a ordem delas.

<<ui:notes.saveView>> guarda tudo isso com um nome, em <<ui:shell.views>>. O menu de uma visualização muda a busca dela, faz uma cópia ou a apaga.

<!-- advanced -->

Uma visualização salva é uma `query`, um `layout` e `options`. Um layout `null` deixa a escolha para cada aparelho.

As opções fazem o que fazem os campos de um bloco `pad-view`, com nomes próprios: `group` é `groupBy`, `table_columns` é `tableColumns`, e `sort` é `{ "by": "due", "desc": true }`. A descrição da API (`/openapi.json`) traz todas. Para mudar uma visualização, envie só as opções que mudam.

Para mostrar uma visualização salva dentro de uma nota, dê o nome dela em um bloco:

````markdown
```pad-view
view = "Reading list"
```
````
