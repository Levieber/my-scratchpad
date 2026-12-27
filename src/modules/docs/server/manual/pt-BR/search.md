---
title: Busca
summary: Encontre notas pelas palavras, tags, propriedades, página e autor, e guarde uma busca para abrir de novo.
english: "cd9bdfa5a943"
---

Digite em <<ui:common.search>> para encontrar notas por qualquer palavra do título ou do texto. Enquanto você digita, a caixa sugere tags, páginas e operadores: escolha um em vez de escrevê-lo.

Acima da lista, você pode restringir o que ela mostra:

- o autor: <<ui:notes.anyone>>, <<ui:notes.me>> ou os agentes
- um Space, ou <<ui:notes.allSpaces>>
- uma ou mais tags

Cada operador da busca aparece como um selo sob a caixa: clique nele para remover o operador.

Para usar uma busca de novo, escolha <<ui:notes.saveView>> e dê um nome a ela. Ela passa a aparecer em <<ui:shell.views>>.

<!-- advanced -->

Uma busca é feita de palavras e operadores, separados por espaços. Todos precisam valer. Um `-` na frente deixa de fora o que o operador encontra.

<<operators>>

Um valor com espaços leva aspas, como em `in:"Project X"`. Datas como `today` são lidas no fuso horário de quem busca.

Com uma condição que não dá para ler, como em `#due<soon`, ou um operador que não existe, a busca é feita mesmo assim, e o app diz o que está errado acima da lista.
