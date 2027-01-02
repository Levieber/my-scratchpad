---
title: Planos e registros com agentes
summary: Combine um plano com um agente de IA em uma nota, acompanhe o trabalho dele e confira o que ele mudou.
english: "7f539b2f689c"
---

Um agente como o Claude Code lê e escreve as mesmas notas que você.

1. Crie uma página para o projeto. Diga o nome dela ao agente.
2. Peça ao agente que escreva ali o plano, como uma lista de tarefas. Mude o plano como mudaria qualquer nota: o agente lê a sua versão antes de continuar.
3. Enquanto trabalha, o agente marca as tarefas, e as listas mostram o quanto o plano avançou. Se o trabalho for longo, peça que ele mantenha um registro.
4. Abra <<ui:shell.agents>>, na barra lateral, para ver o que os agentes mudaram. Escolha <<ui:agents.markReviewed>> para o que você aprova, e <<ui:agents.revert>> para desfazer o resto.

<!-- advanced -->

É assim que um agente mantém um plano e um registro que uma pessoa consegue acompanhar.

**O plano** é uma nota sob a página do projeto, com a tag `plan` e uma tarefa para cada passo:

```text
## Goal
Imports show a preview before anything is saved.

## Steps
- [x] Read how imports work today
- [ ] Add the preview
- [ ] Try it with a large file

## Decisions
- The preview reads the file on the server, so every client gets it.
```

- Marque um passo trocando só a linha dele (`scratchpad_replace`, `pad replace`), nunca enviando a nota inteira, para que uma mudança feita pela pessoa nesse meio-tempo continue lá.
- De um plano ou registro que ficou longo, leia só a seção necessária (`scratchpad_get` com `section`, `pad show --section`). Sem dizer uma, `scratchpad_get` lista as seções de uma nota longa, como faz `pad show --outline`.
- Abra a nota que um `[[link]]` indica sem precisar buscá-la (`scratchpad_get` com `link`, `pad show --link`).
- Antes de continuar, leia o que mudou desde a última leitura (`scratchpad_diff` com `since`, `pad diff --since`).
- Escreva uma decisão no plano quando ela for tomada, com o motivo.

**O registro** é outra nota, com a tag `log`, que só cresce. Acrescente uma linha para cada coisa feita (`scratchpad_append`, `pad append`), com o horário na frente:

```text
2026-09-23 14:02 — read the import code; it saves in one transaction
2026-09-23 14:40 — preview answers the first 20 notes
```

Esta nota mostra todos os planos e os registros mais recentes de um projeto:

````markdown
```pad-view
query = '#plan in:"Project X"'
layout = "board"
group = "checklist"
```

```pad-view
query = '#log in:"Project X"'
limit = 5
```
````
