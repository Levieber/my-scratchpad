---
title: Escrevendo notas
summary: Escreva, formate e ligue notas, marque tarefas e volte a uma versão anterior.
english: "dd87967e0973"
---

<<ui:shell.newNote>> abre uma nota vazia, que é salva enquanto você digita, mesmo sem conexão. <<ui:editor.write>> é onde você digita, e <<ui:editor.read>> mostra o resultado.

- **Formate** com os botões acima do texto, como <<ui:write.bold>>, <<ui:write.heading>> e <<ui:write.bulletedList>>.
- **Ligue** a outra nota com <<ui:write.linkToNote>>. A outra nota mostra isso em <<ui:editor.linkedFrom>>.
- **Adicione uma imagem ou um arquivo** com <<ui:files.add>>, colando ou soltando sobre o texto. Imagens aparecem em <<ui:editor.read>>, um PDF abre no navegador com <<ui:files.preview>> e os outros arquivos são baixados. Adicionado sem conexão, ele espera neste dispositivo e é enviado depois.
- **Fotos HEIC**, o tipo que os aparelhos da Apple tiram, são adicionadas como JPEG de um iPhone ou do Safari. Outros navegadores não as abrem: em um Mac, antes clique com o botão direito na foto no Finder e escolha **Ações Rápidas** e **Converter Imagem**.
- **Tamanho máximo:** um arquivo pode ter até <<setting:file-limit>> ao ser enviado, e todos os seus arquivos juntos, até <<setting:file-space>>. As imagens são convertidas ao chegar e costumam ficar menores: é esse tamanho que conta no seu espaço.
- **Adicione a partir de outro aplicativo:** com o Scratchpad instalado no Android, ou pelo Chrome ou Edge no computador, escolha-o no menu de compartilhar do outro aplicativo. O que você compartilha, incluindo fotos e arquivos, vira uma nota nova.
- **Veja todos os arquivos** em <<ui:accountNav.files>>, dentro de <<ui:accountNav.title>>: quais notas usam cada um, e quando um que nenhuma nota usa é removido. Para excluir um arquivo na hora, tire-o das notas e escolha <<ui:trash.forever>> ali. Nenhum backup pode trazê-lo de volta.
- **Marque tarefas** em <<ui:editor.read>>: clique na caixa de uma tarefa.
- **Volte atrás** com <<ui:editor.history>>: escolha uma versão e depois <<ui:history.restoreThis>>.
- **Apague** com <<ui:common.delete>>. A nota fica na <<ui:shell.trash>> por <<trash-days>> dias, e de lá você pode restaurá-la. Uma que mudou em outro lugar depois que você a viu não é apagada: abra para ver a mudança e, se ainda quiser, apague de novo.

<!-- advanced -->

Uma nota é markdown, guardada exatamente como foi escrita:

- `- [ ] item` é uma tarefa a fazer e `- [x] item` uma já feita.
- `[[Título da nota]]` liga a uma nota pelo título ou id, e `[[id|texto]]` mostra outras palavras. Digitar `[[` sugere notas.
- `![o que ela mostra](/api/files/<id>)` é uma imagem e `[nome](/api/files/<id>)` qualquer outro arquivo. O que está entre os colchetes aparece sob a imagem e é tudo o que um agente lê dela, então diga o que ela mostra.
- Tabelas, texto riscado e endereços da web funcionam como no GitHub. HTML aparece como texto.
- Um bloco cercado com o nome de um componente, como `pad-view`, aparece vivo.
- Quatro espaços ou uma tabulação colocam a linha dentro do item de lista acima dela.

Em uma citação, use espaços depois do `>`: <<ui:editor.read>> não conta uma tabulação ali como recuo. A nota em si guarda cada caractere.

Isso atrapalha você, ou outra coisa aparece diferente do que você espera? [Abra uma issue](https://github.com/Levieber/my-scratchpad/issues) e conte o que estava escrevendo.

Ao renomear uma nota, os links para o título antigo podem ser atualizados: o aplicativo oferece isso, e `pad set --update-links` ou `update_links` fazem o mesmo de fora.
