---
title: Compartilhando uma nota
summary: Dê a qualquer pessoa um link que lê uma nota, e encerre-o quando quiser.
english: "ab1092f7a15d"
---

Abra a nota e escolha <<ui:common.share>>, depois <<ui:share.create>>. Quem tiver o link lê a versão mais recente da nota, sem entrar com uma conta. Não pode mudá-la, nem vê suas tags, autor ou histórico.

As notas que ela liga ou mostra em uma lista não são compartilhadas junto. <<ui:share.shareThem>> as inclui.

As imagens e os arquivos dela vão junto, e só pelo link: ao revogá-lo, eles também deixam de abrir.

<<ui:share.previews>> permite que aplicativos de conversa mostrem o título e a primeira linha da nota quando você envia o link. Deixe desativada para o que for privado: o link pode então ficar registrado nos logs dos servidores por onde passa.

<<ui:shell.shared>>, na barra lateral, lista todos os links. Ali, <<ui:share.revoke>> encerra um na hora, e <<ui:share.renew>> o troca por um link novo.

<!-- advanced -->

`pad share <id>` cria o link e `pad share <id> --preview` diz o que ele mostraria, sem criá-lo. As opções `embeds` e `links` incluem as notas que as visualizações dela mostram e as que ela liga. `--address standard` ativa a prévia do link. Para desativá-la é preciso um link novo: `pad share <id> --renew --address private`.

Uma nota compartilhada é pública para quem tiver o link, então um agente só compartilha ou revoga quando alguém pede.
