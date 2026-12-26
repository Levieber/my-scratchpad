---
title: Páginas e Spaces
summary: Guarde notas sob outras notas e agrupe áreas inteiras da vida ou do trabalho em Spaces.
english: "90a13db1bfb2"
---

Qualquer nota pode conter outras, e então é uma página. Abra-a e escolha <<ui:editor.subpage>> para adicionar uma nota sob ela. Elas aparecem ali em <<ui:editor.subpages>>, e em <<ui:shell.pages>> na barra lateral.

Um Space é uma área principal, como trabalho ou casa. Crie um com <<ui:home.newSpace>> na página inicial, e depois restrinja qualquer lista a ele.

Uma página pode conter muitas entradas pequenas, como despesas. Escolha <<ui:notes.makeRecords>> no menu dela para tirá-las das listas do dia a dia. Ligue <<ui:notes.includeRecords>> para listá-las também.

<!-- advanced -->

- O `parent_id` de uma nota é a página sob a qual ela está. `null` a leva para o topo.
- `in:"Project X"` em uma busca encontra as notas sob uma página, em qualquer nível.
- Um Space é uma nota com a tag `kind:space`, e uma página de registros, uma com `kind:records`.
- Uma lista deixa de fora as notas sob uma página de registros, a não ser que busque algo, peça as notas daquela página ou envie `records=true`. Os totais sempre as contam.
