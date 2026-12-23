---
title: Guia: tarefas
summary: Guarde afazeres como listas em uma nota, ou como notas em um quadro com datas.
english: cc12b577ce48
---

**Alguns passos de uma mesma coisa** cabem em uma nota. Escreva cada um como tarefa e marque-o em <<ui:editor.read>>. As listas mostram o quanto cada nota avançou.

**Tarefas com datas ou etapas** ficam melhor em uma nota cada:

1. Dê a cada uma a tag `task` e, em <<ui:properties.title>>, um `status` (`todo`, `doing`, `done`) e uma data `due`.
2. Busque a tag, escolha o layout <<ui:views.layouts.board>> e agrupe por `status`. Arraste uma nota para ela avançar.
3. Em <<ui:properties.show>>, adicione `due`. Em <<ui:properties.highlights>>, dê uma cor às datas que já passaram.
4. Guarde com <<ui:notes.saveView>>.

<!-- advanced -->

Uma tarefa é uma nota com tags como `task`, `status:todo` e `due:2026-12-20`. Esta nota mostra o que está atrasado e o quadro:

````markdown
```pad-stat
label = "Overdue"
query = "#task #due<today -#status:done"
```

```pad-view
query = "#task"
layout = "board"
group = "status:"
columns = ["todo", "doing", "done"]
properties = ["due"]

[groups.done]
latest = 5

[[highlight]]
when = "due<today"
tone = "danger"
label = "overdue"
```
````

Uma tarefa que se repete é um modelo com `every:` e `next:`, como explica a página `templates`.
