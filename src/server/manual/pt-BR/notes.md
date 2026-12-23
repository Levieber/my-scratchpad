---
title: Escrevendo notas
summary: Escreva, formate e ligue notas, marque tarefas e volte a uma versão anterior.
english: 2b86a635f4ca
---

<<ui:shell.newNote>> abre uma nota vazia, que é salva enquanto você digita, mesmo sem conexão. <<ui:editor.write>> é onde você digita, e <<ui:editor.read>> mostra o resultado.

- **Formate** com os botões acima do texto, como <<ui:write.bold>>, <<ui:write.heading>> e <<ui:write.bulletedList>>.
- **Ligue** a outra nota com <<ui:write.linkToNote>>. A outra nota mostra isso em <<ui:editor.linkedFrom>>.
- **Marque tarefas** em <<ui:editor.read>>: clique na caixa de uma tarefa.
- **Volte atrás** com <<ui:editor.history>>: escolha uma versão e depois <<ui:history.restoreThis>>.
- **Apague** com <<ui:common.delete>>. A nota fica em <<ui:trash.recentlyDeleted>> por <<trash-days>> dias, e de lá você pode restaurá-la.

<!-- advanced -->

Uma nota é markdown, guardada exatamente como foi escrita:

- `- [ ] item` é uma tarefa a fazer e `- [x] item` uma já feita.
- `[[Título da nota]]` liga a uma nota pelo título ou id, e `[[id|texto]]` mostra outras palavras. Digitar `[[` sugere notas.
- Tabelas, texto riscado e endereços da web funcionam como no GitHub. HTML aparece como texto.
- Um bloco cercado com o nome de um componente, como `pad-view`, aparece vivo.

Ao renomear uma nota, os links para o título antigo podem ser atualizados: o aplicativo oferece isso, e `pad set --update-links` ou `update_links` fazem o mesmo de fora.
