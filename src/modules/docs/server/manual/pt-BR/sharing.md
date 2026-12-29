---
title: Compartilhando uma nota
summary: Dê a qualquer pessoa um link que lê uma nota, e encerre-o quando quiser.
english: "07ff024ac62f"
---

Abra a nota e escolha <<ui:common.share>>, depois <<ui:share.create>>. Quem tiver o link lê a versão mais recente da nota, sem entrar com uma conta. Não pode mudá-la, nem vê suas tags, autor ou histórico.

As notas que ela liga ou mostra em uma lista não são compartilhadas junto. Você pode incluí-las ao criar o link, ou depois com <<ui:share.shareThem>>. <<ui:share.onlyThis>> encerra os links que elas receberam assim e mantém o desta nota. Uma nota que já tinha um link continua compartilhada. A que recebeu o link assim o perde, mesmo que você já o tenha enviado a alguém.

As imagens e os arquivos dela vão junto, e só pelo link: ao revogá-lo, eles também deixam de abrir.

<<ui:share.previews>> permite que aplicativos de conversa mostrem o título e a primeira linha da nota quando você envia o link. Deixe desativada para o que for privado: o link pode então ficar registrado nos logs dos servidores por onde passa.

<<ui:shell.shared>>, na barra lateral, lista todos os links. Ali, <<ui:share.edit>> muda o que é compartilhado com a nota e a prévia do link, <<ui:share.revoke>> encerra um na hora, e <<ui:share.renew>> o troca por um link novo.

Quem visita vê o que um componente como `pad-stat` mostra, e nunca a busca ou a fórmula do bloco. Quando o aplicativo não tem certeza de que um bloco foi retirado por inteiro, ele deixa de fora todo o texto da nota, e avisa você ao compartilhá-la. Corrija a nota e o mesmo link mostra o texto. Confira os blocos dela:

- A cerca que fecha um bloco é recuada em três espaços no máximo, contados de onde o bloco está.
- Em uma citação, cada linha do bloco começa com `>`, até as vazias.
- Um bloco em uma nota de rodapé precisa que o texto se refira a essa nota de rodapé.
- Uma nota com um bloco e milhares de notas de rodapé é grande demais para conferir. Divida-a.

<!-- advanced -->

`pad share <id>` cria o link e `pad share <id> --preview` diz o que ele mostraria, sem criá-lo. As opções `embeds` e `links` incluem as notas que as visualizações dela mostram e as que ela liga. `--address standard` ativa a prévia do link. Para desativá-la é preciso um link novo: `pad share <id> --renew --address private`. `pad unshare <id>` encerra o link e os que ele trouxe, e com `--along` só os que ele trouxe.

Uma nota compartilhada é pública para quem tiver o link, então um agente só compartilha ou revoga quando alguém pede.
